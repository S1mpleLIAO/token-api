package middleware

import (
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMediaFallbackAndErrors(t *testing.T) {
	r := gin.New()
	r.POST("/v1/audio/speech", PinMediaRoute(func(c *gin.Context) { c.String(200, "fallback"); c.Abort() }))
	w := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/v1/audio/speech", strings.NewReader(`{"model":"tts-1"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)
	if w.Body.String() != "fallback" {
		t.Fatal(w.Body.String())
	}
	r.GET("/err", func(c *gin.Context) {
		c.Writer = &mediaWriter{ResponseWriter: c.Writer}
		c.JSON(502, gin.H{"error": "api.modelverse.cn"})
	})
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/err", nil))
	if w.Code != 502 || strings.Contains(w.Body.String(), "modelverse") || !strings.Contains(w.Body.String(), "error") {
		t.Fatal(w.Code, w.Body.String())
	}
}
