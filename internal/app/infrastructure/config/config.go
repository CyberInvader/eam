package config

import (
	"encoding/hex"
	"errors"
	"net"
	"net/url"
	"strings"
)

type AppConfig struct {
	// Address listens on the private Compose network. Caddy terminates TLS.
	Address string `env:"LISTEN_ADDR,default=:8080"`
	// PublicOrigin is also the allowed origin for state-changing browser requests.
	PublicOrigin string `env:"PUBLIC_ORIGIN,required"`
	// AccessHash is a SHA-256 digest of a randomly generated high-entropy access token.
	AccessHash string `env:"STUDIO_ACCESS_SHA256,required"`
	// APIKey is read only by the outbound adapter.
	APIKey string `env:"OPENAI_API_KEY,required"`
	// Model must support Responses streaming and function calls.
	Model string `env:"OPENAI_MODEL,default=gpt-4.1"`
}

func (c AppConfig) Validate() error {
	u, err := url.Parse(c.PublicOrigin)
	if err != nil || u.Hostname() == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.ForceQuery {
		return errors.New("PUBLIC_ORIGIN must be a bare HTTPS origin")
	}
	if u.Scheme != "https" {
		ip := net.ParseIP(u.Hostname())
		if u.Scheme != "http" || !(u.Hostname() == "localhost" || ip != nil && ip.IsLoopback()) {
			return errors.New("PUBLIC_ORIGIN requires HTTPS except on loopback")
		}
	}
	if raw, err := hex.DecodeString(c.AccessHash); err != nil || len(raw) != 32 {
		return errors.New("STUDIO_ACCESS_SHA256 must contain 64 hex digits")
	}
	if strings.TrimSpace(c.APIKey) == "" || strings.TrimSpace(c.Model) == "" {
		return errors.New("configure OPENAI_API_KEY and OPENAI_MODEL")
	}
	return nil
}
