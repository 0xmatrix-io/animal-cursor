//go:build !windows

package updater

import "os"

// Simulate MoveFileW's no-replace behavior in host-side filesystem tests.
func moveNoReplace(src, dst string) error {
	if err := os.Link(src, dst); err != nil {
		return err
	}
	if err := os.Remove(src); err != nil {
		_ = os.Remove(dst)
		return err
	}
	return nil
}
func pinned(path string) (*os.File, error) { return os.Open(path) }
