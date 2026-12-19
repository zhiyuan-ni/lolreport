package desktop

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

//go:embed resources/riot-root.pem
var riotCA []byte

var safeID = regexp.MustCompile("^[A-Za-z0-9_-]{1,160}$")
var errNoClient = errors.New("Cannot find the lockfile. Sign in and stay in the League lobby, or specify the game folder with -dir.")
var errUnsupportedRegion = errors.New("could not confirm an EUW or EUNE account")
var errNoPlayer = errors.New("current player ID unavailable")

type object = map[string]any
type client struct {
	local, europe                   *http.Client
	base, password, owner, platform string
	installDir                      string
	interval                        time.Duration
	next                            time.Time
}

func lockFile(dir string) ([]byte, string, error) {
	return clientLock(context.Background(), dir)
}

func clientLock(ctx context.Context, dir string) ([]byte, string, error) {
	var paths []string
	if dir != "" {
		paths = []string{dir}
	} else {
		// Only query installation paths. No process command lines or environment dumps.
		shell := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
		cmd := exec.CommandContext(ctx, shell, "-NoProfile", "-NonInteractive", "-Command",
			"[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process -Name LeagueClientUx,LeagueClient -ErrorAction SilentlyContinue | ForEach-Object { if ($_.Path) { Split-Path $_.Path } }")
		quietProcess(cmd)
		out, _ := cmd.Output()
		paths = append(strings.Split(string(out), "\n"), `C:\Riot Games\League of Legends`, `D:\Riot Games\League of Legends`)
	}
	failure := errNoClient
	for _, p := range paths {
		p = strings.Trim(strings.TrimSpace(p), "\"\uFEFF")
		if p == "" || strings.HasPrefix(p, `\\`) {
			continue
		}
		if filepath.Base(p) != "lockfile" {
			p = filepath.Join(p, "lockfile")
		}
		if ctx.Err() != nil {
			return nil, "", ctx.Err()
		}
		if b, e := os.ReadFile(p); e == nil {
			return b, filepath.Dir(p), nil
		} else if errors.Is(e, os.ErrPermission) {
			failure = os.ErrPermission
		}
	}
	return nil, "", failure
}
func connect(b []byte) (*client, error) {
	f := strings.Split(strings.TrimSpace(string(b)), ":")
	if len(f) != 5 || f[4] != "https" || f[3] == "" {
		return nil, errors.New("invalid lockfile format")
	}
	port, e := strconv.ParseUint(f[2], 10, 16)
	if e != nil || port == 0 {
		return nil, errors.New("invalid LCU port")
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(riotCA) {
		return nil, errors.New("invalid Riot root certificate")
	}
	// The LCU certificate may lack an IP SAN. Verify its chain against only
	// Riot's local client CA. This transport never connects outside loopback.
	local := &tls.Config{MinVersion: tls.VersionTLS12, InsecureSkipVerify: true, VerifyConnection: func(s tls.ConnectionState) error {
		intermediates := x509.NewCertPool()
		for _, cert := range s.PeerCertificates[1:] {
			intermediates.AddCert(cert)
		}
		_, err := s.PeerCertificates[0].Verify(x509.VerifyOptions{Roots: roots, Intermediates: intermediates})
		return err
	}}
	return &client{local: transport(local), europe: transport(nil), base: fmt.Sprintf("https://127.0.0.1:%d", port), password: f[3], interval: 350 * time.Millisecond}, nil
}
func transport(cfg *tls.Config) *http.Client {
	return &http.Client{Timeout: 20 * time.Second, Transport: &http.Transport{TLSClientConfig: cfg, MaxConnsPerHost: 1, IdleConnTimeout: 60 * time.Second},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}
func wait(ctx context.Context, d time.Duration) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(d):
		return nil
	}
}
func (c *client) get(ctx context.Context, path string) (any, error) {
	return c.request(ctx, c.local, c.base+path, "")
}

func (c *client) request(ctx context.Context, h *http.Client, url, token string) (any, error) {
	for attempt := 0; ; attempt++ {
		if err := wait(ctx, time.Until(c.next)); err != nil {
			return nil, err
		}
		req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
		if err != nil {
			return nil, errors.New("invalid request format")
		}
		if h == c.local {
			req.SetBasicAuth("riot", c.password)
		} else {
			if token == "" {
				return nil, errors.New("missing client session")
			}
			req.Header.Set("Authorization", "Bearer "+token)
			req.Header.Set("Accept", "application/json")
			req.Header.Set("User-Agent", "LOLReport/"+version)
		}
		c.next = time.Now().Add(c.interval)
		res, err := h.Do(req)
		if err != nil {
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			var ce *tls.CertificateVerificationError
			var ca x509.UnknownAuthorityError
			var ci x509.CertificateInvalidError
			if errors.As(err, &ce) || errors.As(err, &ca) || errors.As(err, &ci) {
				return nil, errors.New("TLS certificate verification failed")
			}
			return nil, errors.New("connection failed or timed out")
		}
		if res.StatusCode != 200 {
			issue := &responseError{status: res.StatusCode}
			if h == c.europe {
				issue.category = classifyResponse(res)
			}
			res.Body.Close()
			if res.StatusCode == 429 && attempt == 0 {
				pause := 5 * time.Second
				v := res.Header.Get("Retry-After")
				if n, e := strconv.Atoi(v); e == nil && n > 0 && n <= 60 {
					pause = time.Duration(n) * time.Second
				} else if date, e := http.ParseTime(v); e == nil {
					pause = time.Until(date)
				} else if v != "" {
					return nil, issue
				}
				if pause > 60*time.Second {
					return nil, issue
				}
				if e := wait(ctx, pause); e != nil {
					return nil, e
				}
				continue
			}
			return nil, issue
		}
		defer res.Body.Close()
		var body any
		dec := json.NewDecoder(io.LimitReader(res.Body, 16<<20))
		dec.UseNumber()
		if dec.Decode(&body) != nil {
			return nil, errors.New("invalid JSON response")
		}
		return body, nil
	}
}
func (c *client) account(ctx context.Context) error {
	v, err := c.get(ctx, "/lol-summoner/v1/current-summoner")
	if err != nil {
		return fmt.Errorf("Cannot read the current player. Check that you are in the lobby (%w)", err)
	}
	id, _ := obj(v)["puuid"].(string)
	if !safeID.MatchString(id) {
		return errNoPlayer
	}
	if c.owner != "" && c.owner != id {
		return errors.New("the signed-in account changed")
	}
	c.owner = id
	return nil
}
func platform(s string) string {
	switch strings.ToUpper(s) {
	case "EUW", "EUW1":
		return "EUW1"
	case "EUNE", "EUN", "EUN1":
		return "EUN1"
	}
	return ""
}
func (c *client) init(ctx context.Context) error {
	if err := c.account(ctx); err != nil {
		return err
	}
	v, err := c.get(ctx, "/riotclient/region-locale")
	if err != nil {
		return fmt.Errorf("could not identify the region (%w)", err)
	}
	region, _ := obj(v)["region"].(string)
	c.platform = platform(region)
	if c.platform == "" {
		return errUnsupportedRegion
	}
	return nil
}
func (c *client) recentPage(ctx context.Context, offset, size int) ([]any, error) {
	if err := c.account(ctx); err != nil {
		return nil, err
	}
	q := fmt.Sprintf("/matches?begIndex=%d&endIndex=%d", offset, offset+size-1)
	path := "/lol-match-history/v1/products/lol/"
	raw, err := c.get(ctx, path+c.owner+q)
	if err != nil && (err.Error() == "HTTP 404" || err.Error() == "HTTP 400") {
		raw, err = c.get(ctx, path+"current-summoner"+q)
	}
	if err != nil {
		return nil, err
	}
	for k := 0; k < 2 && obj(raw) != nil; k++ {
		raw = obj(raw)["games"]
	}
	rows, ok := raw.([]any)
	if !ok {
		return nil, errors.New("unknown match list format")
	}
	return rows, nil
}
