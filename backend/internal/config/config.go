package config

import (
	"os"

	"github.com/joho/godotenv"
)

const (
	defaultDatabaseURL = "postgres://pingspan:pingspan_dev@localhost:5433/pingspan?sslmode=disable"
	defaultPort        = "8080"
)

// Config centraliza la configuración cargada desde variables de entorno o archivos .env.
type Config struct {
	DatabaseURL string
	Port        string
}

// Load carga .env si existe en el directorio actual (backend/) o en la raíz del proyecto (../.env),
// y devuelve la configuración con valores por defecto seguros para desarrollo local.
func Load() Config {
	// Ignoramos errores si los archivos .env no existen; las variables de entorno del sistema siempre tienen prioridad.
	_ = godotenv.Load(".env")
	_ = godotenv.Load("../.env")

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = defaultDatabaseURL
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = defaultPort
	}

	return Config{
		DatabaseURL: dbURL,
		Port:        port,
	}
}
