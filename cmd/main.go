package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	bootstrap "eam.studio/cloud/internal"
	"eam.studio/cloud/internal/app/infrastructure/config"
	"github.com/sethvargo/go-envconfig"
)

func main() {
	if len(os.Args) == 2 && os.Args[1] == "healthcheck" {
		client := &http.Client{Timeout: 3 * time.Second}
		response, err := client.Get("http://127.0.0.1:8080/login")
		if err != nil {
			os.Exit(1)
		}
		response.Body.Close()
		if response.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		return
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var cfg config.AppConfig
	if err := envconfig.Process(ctx, &cfg); err != nil {
		log.Fatal("invalid environment configuration")
	}
	if err := bootstrap.RunService(ctx, cfg); err != nil {
		log.Fatal(err)
	}
}
