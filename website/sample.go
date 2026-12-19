// Command sample renders the website demo using the app's offline sample data.
package main

import (
	"log"
	"os"
	"path/filepath"

	"aramreport/probe/annual"
)

func main() {
	if len(os.Args) != 2 {
		log.Fatal("Usage: go run sample.go <website directory>")
	}
	dir := os.Args[1]
	path, err := annual.WriteSample(dir, "en")
	if err != nil {
		log.Fatal(err)
	}
	if err := os.Rename(path, filepath.Join(dir, "sample.html")); err != nil {
		log.Fatal(err)
	}
}
