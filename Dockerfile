FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
COPY vendor ./vendor
COPY cmd ./cmd
COPY internal ./internal
COPY public ./public
COPY assets ./assets
RUN CGO_ENABLED=0 go build -buildvcs=false -mod=vendor -trimpath -ldflags="-s -w" -o /out/studio ./cmd

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /out/studio /studio
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/studio"]
