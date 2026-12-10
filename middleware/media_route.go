package middleware

import (
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/gin-gonic/gin"
)

// PinMediaRoute selects only catalogued models on shared host endpoints.
// Keep the public path, authentication and distribution chain intact.
func PinMediaRoute(fallback gin.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.ContentType() != "application/json" {
			fallback(c)
			return
		}
		req, err := getModelFromJSONBody(c)
		if err != nil {
			fallback(c)
			return
		}
		key := ""
		switch c.Request.URL.Path {
		case "/v1/audio/speech":
			if req.Model == "IndexTTS-2.5" {
				key = "modelverse"
			}
		case "/v1/video/generations":
			switch req.Model {
			case "MiniMax-H3", "wan3.0-video":
				key = "modelverse"
			case "minimax-h3-fast", "minimax-h3-cinema":
				key = "yingzuo"
			default:
				if strings.HasPrefix(req.Model, "video-minimaxH3-") {
					key = "yingzuo"
				}
			}
		}
		if key == "" {
			fallback(c)
			return
		}
		g := jsplugin.DefaultRegistry.Generation()
		if g != nil {
			if plugin, ok := g.Get(key); ok {
				for _, b := range jsplugin.PluginRouteBindings(plugin) {
					if b.Route.Type == jsplugin.RouteTypeSubmit && b.Route.Method == http.MethodPost && strings.TrimPrefix(b.Route.Path, "/"+key) == c.Request.URL.Path {
						c.Set(jsplugin.ContextKeyPinnedRoute, jsplugin.PinnedRoute{Generation: g, Plugin: plugin, Route: b.Route})
						c.Writer = &mediaWriter{ResponseWriter: c.Writer}
						c.Next()
						return
					}
				}
			}
		}
		c.AbortWithStatusJSON(503, gin.H{"error": gin.H{"message": "Model temporarily unavailable"}})
	}
}

func MediaOr(media, other gin.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		if _, ok := c.Get(jsplugin.ContextKeyPinnedRoute); ok {
			media(c)
			return
		}
		other(c)
	}
}

// Do not return provider diagnostics on public submissions. Keep HTTP status
// and request ID so operators can trace the original error in the logs.
type mediaWriter struct {
	gin.ResponseWriter
	handled bool
}

func (w *mediaWriter) Write(b []byte) (int, error) {
	if w.Status() < 400 {
		return w.ResponseWriter.Write(b)
	}
	if !w.handled {
		w.handled = true
		w.Header().Del("Content-Length")
		w.Header().Set("Content-Type", "application/json")
		msg := `{"error":{"message":"Task submission failed. Check model, parameters and quota."}}`
		if _, err := w.ResponseWriter.Write([]byte(msg)); err != nil {
			return 0, err
		}
	}
	return len(b), nil
}
func (w *mediaWriter) WriteString(s string) (int, error) { return w.Write([]byte(s)) }
