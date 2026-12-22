package checker

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"time"
)

// Result representa el resultado estandarizado de un chequeo de disponibilidad.
type Result struct {
	Status     string `json:"status"` // "UP" | "DOWN"
	LatencyMs  int64  `json:"latency_ms"`
	StatusCode int    `json:"status_code"`
	Error      string `json:"error,omitempty"`
}

// CheckHTTP realiza una petición HTTP GET al target indicado.
// El timeout limita tanto el contexto de la petición como el cliente HTTP completo
// (resolución DNS, handshake TCP/TLS, redirecciones y lectura de cabeceras).
func CheckHTTP(ctx context.Context, target string, timeout time.Duration) Result {
	// Derivamos un contexto con fecha límite para cancelar la operación si excede el timeout.
	reqCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	client := &http.Client{
		Timeout: timeout,
	}

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, target, nil)
	if err != nil {
		return Result{
			Status: "DOWN",
			Error:  err.Error(),
		}
	}

	// Registramos el instante inicial y usamos time.Since para medir la latencia monotónica real.
	start := time.Now()
	resp, err := client.Do(req)
	latency := time.Since(start).Milliseconds()

	if err != nil {
		return Result{
			Status:    "DOWN",
			LatencyMs: latency,
			Error:     err.Error(),
		}
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 200 && resp.StatusCode < 400 {
		return Result{
			Status:     "UP",
			LatencyMs:  latency,
			StatusCode: resp.StatusCode,
		}
	}

	return Result{
		Status:     "DOWN",
		LatencyMs:  latency,
		StatusCode: resp.StatusCode,
		Error:      fmt.Sprintf("HTTP status %d", resp.StatusCode),
	}
}

// CheckTCP intenta abrir una conexión TCP al host:puerto especificado.
// El timeout controla cuánto tiempo espera el dialer antes de abortar el intento de conexión.
func CheckTCP(ctx context.Context, target string, timeout time.Duration) Result {
	dialCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	dialer := &net.Dialer{
		Timeout: timeout,
	}

	// time.Since calcula la duración exacta desde start usando el reloj monotónico de Go.
	start := time.Now()
	conn, err := dialer.DialContext(dialCtx, "tcp", target)
	latency := time.Since(start).Milliseconds()

	if err != nil {
		return Result{
			Status:    "DOWN",
			LatencyMs: latency,
			Error:     err.Error(),
		}
	}
	defer conn.Close()

	return Result{
		Status:    "UP",
		LatencyMs: latency,
	}
}

// CheckDNS resuelve los registros de direcciones (A/AAAA) del dominio indicado.
// El contexto con timeout cancela la consulta DNS si el resolver no responde a tiempo.
func CheckDNS(ctx context.Context, target string, timeout time.Duration) Result {
	dnsCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	// Medimos únicamente el tiempo que toma la resolución DNS mediante time.Since.
	start := time.Now()
	addrs, err := net.DefaultResolver.LookupHost(dnsCtx, target)
	latency := time.Since(start).Milliseconds()

	if err != nil {
		return Result{
			Status:    "DOWN",
			LatencyMs: latency,
			Error:     err.Error(),
		}
	}

	if len(addrs) == 0 {
		return Result{
			Status:    "DOWN",
			LatencyMs: latency,
			Error:     "no DNS records found",
		}
	}

	return Result{
		Status:    "UP",
		LatencyMs: latency,
	}
}
