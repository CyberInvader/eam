package domain

import (
	"testing"
	"time"
)

func TestSessionExpiration(t *testing.T) {
	now := time.Unix(1800000000, 0)
	digest := [32]byte{1}
	s := NewSession(digest, now.Add(time.Hour))
	if s.Digest() != digest {
		t.Fatal("wrong lookup digest")
	}
	for _, tc := range []struct {
		delta  time.Duration
		active bool
	}{{0, true}, {time.Hour - time.Second, true}, {time.Hour, false}, {2 * time.Hour, false}} {
		if s.Active(now.Add(tc.delta)) != tc.active {
			t.Error(tc)
		}
	}
}
