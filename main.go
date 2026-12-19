// Command LOLReport opens the report center or runs a requested CLI operation.
package main

import (
	"os"

	"aramreport/probe/desktop"
)

func main() {
	os.Exit(desktop.Run())
}
