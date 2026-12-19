package desktop

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const defaultEU = "euc1-red.pp.sgp.pvp.net"

// Configuration can select a known Riot EU host. Never forward a session
// to an arbitrary URL supplied by a file, an HTTP redirect or a CLI option.
func europeRoute(dir, region string) (string, string) {
	if dir == "" {
		return defaultEU, "EU default"
	}
	f, err := os.Open(filepath.Join(dir, "system.yaml"))
	if err != nil {
		return defaultEU, "EU default (no system.yaml)"
	}
	defer f.Close()
	return configuredRoute(f, region)
}

// Read only simple indented mappings under region_data in League's system.yaml.
// Unsupported YAML syntax cannot introduce network destinations.
func configuredRoute(r io.Reader, region string) (string, string) {
	type key struct {
		indent int
		name   string
	}
	var stack []key
	sc := bufio.NewScanner(io.LimitReader(r, 4<<20))
	sc.Buffer(make([]byte, 4096), 1<<20)
	for sc.Scan() {
		line := strings.TrimPrefix(sc.Text(), "\uFEFF")
		line, _, _ = strings.Cut(line, "#")
		clean := strings.TrimLeft(line, " ")
		name, val, ok := strings.Cut(clean, ":")
		if !ok || strings.HasPrefix(clean, "-") {
			continue
		}
		name = strings.Trim(strings.TrimSpace(name), "'\"")
		depth := len(line) - len(clean)
		for len(stack) > 0 && stack[len(stack)-1].indent >= depth {
			stack = stack[:len(stack)-1]
		}
		val = strings.Trim(strings.TrimSpace(val), "'\"")
		if val == "" {
			stack = append(stack, key{depth, name})
			continue
		}
		if name != "player_platform_edge_url" || len(stack) < 2 || stack[0].name != "region_data" || platform(stack[1].name) != region {
			continue
		}
		switch strings.TrimSuffix(strings.ToLower(val), "/") {
		case "https://" + defaultEU:
			return defaultEU, "client configuration"
		case "https://euc1-green.pp.sgp.pvp.net":
			return "euc1-green.pp.sgp.pvp.net", "client configuration"
		case "https://euc.pp.riotgames.com":
			return "euc.pp.riotgames.com", "client configuration"
		default:
			return "", "unrecognized EU route in client configuration"
		}
	}
	return defaultEU, "EU default (no matching entry)"
}

type responseError struct {
	status   int
	category string
}

func (e *responseError) Error() string { return fmt.Sprintf("HTTP %d", e.status) }

func (e *responseError) refusal() bool {
	switch e.category {
	case "HTML response", "insufficient scope", "insufficient permissions", "access denied", "forbidden":
		return true
	}
	return false
}

// Return only fixed labels. Service error messages may contain private data.
func classifyResponse(res *http.Response) string {
	data, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
	text := strings.ToLower(strings.TrimSpace(string(data)))
	if strings.Contains(strings.ToLower(res.Header.Get("Content-Type")), "text/html") || strings.HasPrefix(text, "<") {
		return "HTML response"
	}
	text += " " + strings.ToLower(res.Header.Get("WWW-Authenticate"))
	// A generic forbidden response does not explain the denial. Any explicit
	// refusal takes precedence over session hints in the same response.
	switch {
	case strings.Contains(text, "insufficient_scope") || strings.Contains(text, "insufficient scope"):
		return "insufficient scope"
	case strings.Contains(text, "insufficient permissions") || strings.Contains(text, "permission denied") || strings.Contains(text, "permission_denied"):
		return "insufficient permissions"
	case strings.Contains(text, "access denied") || strings.Contains(text, "access_denied"):
		return "access denied"
	case strings.Contains(text, "forbidden"):
		return "forbidden"
	case strings.Contains(text, "expired"):
		return "expiry reported"
	case strings.Contains(text, "invalid_token") || strings.Contains(text, "invalid token") || strings.Contains(text, "invalid-token"):
		return "invalid session reported"
	case strings.TrimSpace(text) == "":
		return "empty response"
	case json.Valid(data):
		return "other JSON response"
	default:
		return "other response"
	}
}

type sessionCheck struct{ Account, Expiry string }
type historyCheck struct {
	Stage         string
	Offset, Count int
	HTTP          int `json:",omitempty"`
	Result        string
}
type sgpDiagnostics struct {
	Host, RouteSource   string
	AuthorizationSource string
	Session             sessionCheck
	SessionRecheck      string        `json:",omitempty"`
	NewSession          *sessionCheck `json:",omitempty"`
	Checks              []historyCheck
}

func (d *sgpDiagnostics) writeTo(b *strings.Builder) {
	fmt.Fprintf(b, "SGP route  |  %s  |  %s\r\n", d.Host, d.RouteSource)
	fmt.Fprintf(b, "SGP authorization  |  %s\r\n", d.AuthorizationSource)
	fmt.Fprintf(b, "Local session hints  |  Account %s  |  Expiry %s\r\n", d.Session.Account, d.Session.Expiry)
	if d.SessionRecheck != "" {
		fmt.Fprintf(b, "Session recheck  |  %s\r\n", d.SessionRecheck)
	}
	if d.NewSession != nil {
		fmt.Fprintf(b, "Updated session  |  Account %s  |  Expiry %s\r\n", d.NewSession.Account, d.NewSession.Expiry)
	}
	for _, step := range d.Checks {
		fmt.Fprintf(b, "SGP %s  |  Offset %d  |  Count %d  |  %s\r\n", step.Stage, step.Offset, step.Count, step.Result)
	}
}

// Unverified claims are diagnostic hints only. Riot decides access.
func inspectSession(session, owner string) sessionCheck {
	check := sessionCheck{"unknown", "unknown"}
	parts := strings.Split(session, ".")
	if len(parts) != 3 {
		return check
	}
	b, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(parts[1], "="))
	var claims struct {
		Sub string
		Exp int64
	}
	if err != nil || json.Unmarshal(b, &claims) != nil {
		return check
	}
	if claims.Sub != "" {
		check.Account = "mismatch"
		if claims.Sub == owner {
			check.Account = "match"
		}
	}
	if claims.Exp > 0 {
		check.Expiry = "current"
		if time.Now().Unix() >= claims.Exp {
			check.Expiry = "expired by local clock"
		}
	}
	return check
}

// Session material exists only for this walk. Only diag enters the report.
type sgpWalk struct {
	c         *client
	diag      *sgpDiagnostics
	session   string
	rechecked bool
}

func newSGPWalk(c *client) *sgpWalk {
	host, source := europeRoute(c.installDir, c.platform)
	return &sgpWalk{c: c, diag: &sgpDiagnostics{Host: host, RouteSource: source, AuthorizationSource: "LCU entitlements access token", Session: sessionCheck{"unchecked", "unchecked"}}}
}

// Use only the access token for this account. The separate entitlement
// and the League session are not substitutes for history authorization.
func historySession(raw any, owner string) (string, sessionCheck) {
	data := obj(raw)
	s, _ := data["accessToken"].(string)
	hints := inspectSession(s, owner)
	if subject, present := data["subject"]; present {
		if subject != owner {
			hints.Account = "mismatch"
		} else if hints.Account == "unknown" {
			hints.Account = "match"
		}
	}
	if owner == "" || hints.Account != "match" || strings.TrimSpace(s) == "" {
		return "", hints
	}
	return s, hints
}

func (w *sgpWalk) loadSession(ctx context.Context) error {
	if err := w.c.account(ctx); err != nil {
		return err
	}
	raw, err := w.c.get(ctx, "/entitlements/v1/token")
	if err != nil {
		return fmt.Errorf("client session unavailable (%w)", err)
	}
	s, hints := historySession(raw, w.c.owner)
	if w.rechecked {
		w.diag.NewSession = &hints
	} else {
		w.diag.Session = hints
	}
	if hints.Account == "mismatch" {
		return errors.New("session account mismatch. Sign in again before scanning")
	}
	if s == "" {
		return errors.New("client access token unavailable or account unconfirmed")
	}
	if w.rechecked {
		if s == w.session {
			w.diag.SessionRecheck = "unchanged"
			return nil
		}
		w.diag.SessionRecheck = "changed"
	}
	w.session = s
	return nil
}

// A retry must preserve the resource, page and region. Never put the path
// or the single-game identifier in diagnostic output.
type historyRequest struct {
	offset, count int
	summary       bool
	single        int64
}

func (w *sgpWalk) fetch(ctx context.Context, stage string, q historyRequest) ([]any, error) {
	offset, count := q.offset, q.count
	base := "https://" + w.diag.Host + "/match-history-query/v1/products/lol/"
	path := "player/" + w.c.owner
	if q.summary {
		path += "/SUMMARY"
	}
	url := base + path + fmt.Sprintf("?startIndex=%d&count=%d&tagsQueryType=AND", offset, count)
	if q.single > 0 {
		url = fmt.Sprintf("%s%s_%d/SUMMARY", base, w.c.platform, q.single)
	}
	raw, err := w.c.request(ctx, w.c.europe, url, w.session)
	unit := "IDs"
	if q.summary {
		unit = "summaries"
		if q.single > 0 {
			raw = []any{raw}
		} else {
			raw = obj(raw)["games"]
		}
	}
	rows, ok := raw.([]any)
	if err == nil && !ok {
		err = errors.New("unknown match list format")
	}
	check := historyCheck{Stage: stage, Offset: offset, Count: count, HTTP: 200, Result: fmt.Sprintf("HTTP 200 (%d %s)", len(rows), unit)}
	if err != nil {
		check.HTTP = 0
		check.Result = err.Error()
		var issue *responseError
		if errors.As(err, &issue) {
			check.HTTP = issue.status
			check.Result += " (" + issue.category + ")"
		}
	}
	if err != nil || (offset == 0 && q.single == 0) || stage == "retry" {
		w.diag.Checks = append(w.diag.Checks, check)
	}
	return rows, err
}

func (w *sgpWalk) query(ctx context.Context, stage string, q historyRequest) ([]any, error) {
	rows, err := w.fetch(ctx, stage, q)
	var issue *responseError
	if w.rechecked || !errors.As(err, &issue) || (issue.status != 401 && issue.status != 403) {
		return rows, err
	}
	if issue.refusal() {
		w.diag.SessionRecheck = "skipped after access refusal"
		return nil, err
	}
	w.rechecked = true
	if e := w.loadSession(ctx); e != nil {
		w.diag.SessionRecheck = "failed"
		return nil, fmt.Errorf("%w (session recheck failed: %v)", err, e)
	}
	if w.diag.SessionRecheck != "changed" {
		return nil, err
	}
	return w.fetch(ctx, "retry", q)
}
func (w *sgpWalk) page(ctx context.Context, offset, count int) ([]any, error) {
	if w.diag.Host == "" {
		return nil, errors.New(w.diag.RouteSource)
	}
	if w.session == "" {
		if err := w.loadSession(ctx); err != nil {
			return nil, err
		}
		if _, err := w.query(ctx, "preflight", historyRequest{count: 1}); err != nil {
			return nil, err
		}
	}
	if e := w.c.account(ctx); e != nil {
		return nil, e
	}
	return w.query(ctx, "page", historyRequest{offset: offset, count: count})
}
