package ports

import "time"

type Access interface {
	Verify(token string) bool
	Issue(time.Time) (string, error)
	Active(token string, now time.Time) bool
	Revoke(token string)
}
