package domain

import "time"

// Session contains only the digest used for lookups, never the bearer cookie.
type Session struct {
	digest  [32]byte
	expires time.Time
}

func NewSession(digest [32]byte, expires time.Time) Session {
	return Session{digest: digest, expires: expires}
}
func (s Session) Digest() [32]byte          { return s.digest }
func (s Session) Active(now time.Time) bool { return now.Before(s.expires) }
