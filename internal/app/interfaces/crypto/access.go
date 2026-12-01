package crypto

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"sync"
	"time"

	"eam.studio/cloud/internal/app/application/apperrors"
	"eam.studio/cloud/internal/app/domain"
)

const Lifetime = 8 * time.Hour

type Access struct {
	hash     [32]byte
	mu       sync.Mutex
	sessions map[[32]byte]domain.Session
}

func NewAccess(hash [32]byte) *Access {
	return &Access{hash: hash, sessions: make(map[[32]byte]domain.Session)}
}
func (a *Access) Verify(token string) bool {
	digest := sha256.Sum256([]byte(token))
	return len(token) > 0 && subtle.ConstantTimeCompare(digest[:], a.hash[:]) == 1
}
func (a *Access) Issue(now time.Time) (string, error) {
	var secret [32]byte
	if _, err := rand.Read(secret[:]); err != nil {
		return "", err
	}
	raw := base64.RawURLEncoding.EncodeToString(secret[:])
	digest := sha256.Sum256([]byte(raw))
	a.mu.Lock()
	defer a.mu.Unlock()
	for k, s := range a.sessions {
		if !s.Active(now) {
			delete(a.sessions, k)
		}
	}
	if len(a.sessions) >= 512 {
		return "", apperrors.Busy
	}
	session := domain.NewSession(digest, now.Add(Lifetime))
	a.sessions[session.Digest()] = session
	return raw, nil
}
func (a *Access) Active(raw string, now time.Time) bool {
	if len(raw) != 43 {
		return false
	}
	key := sha256.Sum256([]byte(raw))
	a.mu.Lock()
	defer a.mu.Unlock()
	s, ok := a.sessions[key]
	if ok && !s.Active(now) {
		delete(a.sessions, key)
		return false
	}
	return ok
}
func (a *Access) Revoke(raw string) {
	key := sha256.Sum256([]byte(raw))
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.sessions, key)
}
