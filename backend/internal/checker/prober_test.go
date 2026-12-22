package checker

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestCheckHTTP_Success(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	}))
	defer ts.Close()

	res := CheckHTTP(context.Background(), ts.URL, 2*time.Second)

	if res.Status != "UP" {
		t.Fatalf("expected status UP, got %q (error: %q)", res.Status, res.Error)
	}
	if res.StatusCode != http.StatusOK {
		t.Fatalf("expected status code %d, got %d", http.StatusOK, res.StatusCode)
	}
	if res.Error != "" {
		t.Fatalf("expected empty error, got %q", res.Error)
	}
	if res.LatencyMs < 0 {
		t.Fatalf("expected non-negative latency, got %d", res.LatencyMs)
	}
}

func TestCheckHTTP_ServerError(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer ts.Close()

	res := CheckHTTP(context.Background(), ts.URL, 2*time.Second)

	if res.Status != "DOWN" {
		t.Fatalf("expected status DOWN, got %q", res.Status)
	}
	if res.StatusCode != http.StatusInternalServerError {
		t.Fatalf("expected status code %d, got %d", http.StatusInternalServerError, res.StatusCode)
	}
	if res.Error == "" {
		t.Fatal("expected error message for HTTP 500, got empty string")
	}
}

func TestCheckHTTP_Timeout(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-time.After(300 * time.Millisecond):
			w.WriteHeader(http.StatusOK)
		case <-r.Context().Done():
		}
	}))
	defer ts.Close()

	res := CheckHTTP(context.Background(), ts.URL, 50*time.Millisecond)

	if res.Status != "DOWN" {
		t.Fatalf("expected status DOWN on timeout, got %q", res.Status)
	}
	if res.Error == "" {
		t.Fatal("expected timeout error message, got empty string")
	}
}

func TestCheckHTTP_InvalidURL(t *testing.T) {
	res := CheckHTTP(context.Background(), "://invalid-url", time.Second)

	if res.Status != "DOWN" {
		t.Fatalf("expected status DOWN for invalid URL, got %q", res.Status)
	}
	if res.Error == "" {
		t.Fatal("expected error message for invalid URL, got empty string")
	}
}

func TestCheckTCP_Success(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("failed to start local TCP listener: %v", err)
	}
	defer ln.Close()

	go func() {
		conn, acceptErr := ln.Accept()
		if acceptErr == nil {
			_ = conn.Close()
		}
	}()

	res := CheckTCP(context.Background(), ln.Addr().String(), 2*time.Second)

	if res.Status != "UP" {
		t.Fatalf("expected status UP, got %q (error: %q)", res.Status, res.Error)
	}
	if res.Error != "" {
		t.Fatalf("expected empty error, got %q", res.Error)
	}
}

func TestCheckTCP_ConnectionRefused(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("failed to allocate local port: %v", err)
	}
	addr := ln.Addr().String()
	_ = ln.Close()

	res := CheckTCP(context.Background(), addr, time.Second)

	if res.Status != "DOWN" {
		t.Fatalf("expected status DOWN for closed port, got %q", res.Status)
	}
	if res.Error == "" {
		t.Fatal("expected error message for closed port, got empty string")
	}
}

func TestCheckDNS_Localhost(t *testing.T) {
	res := CheckDNS(context.Background(), "localhost", 2*time.Second)

	if res.Status != "UP" {
		t.Fatalf("expected status UP for localhost, got %q (error: %q)", res.Status, res.Error)
	}
	if res.Error != "" {
		t.Fatalf("expected empty error, got %q", res.Error)
	}
}
