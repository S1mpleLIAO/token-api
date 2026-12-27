package middleware

import (
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/constant"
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
			protectMediaResponse(c)
			c.AbortWithStatusJSON(invalidRequestStatus(err), gin.H{})
			return
		}
		if req.Model == "" {
			rejectMedia(c, mediaMissing("model"))
			return
		}
		key := constant.MediaTaskPlugin(req.Model)
		if key == "" {
			fallback(c)
			return
		}
		if (c.Request.URL.Path == "/v1/audio/speech") != (req.Model == "IndexTTS-2.5") {
			rejectMedia(c, mediaInvalid("model", "Choose a model matching the requested operation."))
			return
		}
		g := jsplugin.DefaultRegistry.Generation()
		if g != nil {
			if plugin, ok := g.Get(key); ok {
				for _, b := range jsplugin.PluginRouteBindings(plugin) {
					if b.Route.Type == jsplugin.RouteTypeSubmit && b.Route.Method == http.MethodPost && strings.TrimPrefix(b.Route.Path, "/"+key) == c.Request.URL.Path {
						c.Set(jsplugin.ContextKeyPinnedRoute, jsplugin.PinnedRoute{Generation: g, Plugin: plugin, Route: b.Route})
						protectMediaResponse(c)
						c.Next()
						return
					}
				}
			}
		}
		protectMediaResponse(c)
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
