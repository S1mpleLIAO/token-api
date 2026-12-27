package middleware

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMediaFallbackAndErrors(t *testing.T) {
	require.NoError(t, i18n.Init())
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
		protectMediaResponse(c)
		c.JSON(502, gin.H{"error": "api.modelverse.cn"})
	})
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/err", nil))
	if w.Code != 502 || strings.Contains(w.Body.String(), "modelverse") || !strings.Contains(w.Body.String(), "error") {
		t.Fatal(w.Code, w.Body.String())
	}
}

func TestValidateH3Variant(t *testing.T) {
	const fast = "minimax-h3-fast"
	const cinema = "minimax-h3-cinema"
	const legacy = "video-minimaxH3-cinema-4k"
	const img = "https://example.com/image.png"
	const wav = "https://example.com/audio.wav"
	for _, tc := range []struct {
		model  string
		fields map[string]any
	}{
		{fast, map[string]any{"prompt": "test"}},
		{fast, map[string]any{"resolution": "480p", "duration": 3.2, "image": img, "seed": 0.0, "n": 1.0, "fps": 60.0, "response_format": "url"}},
		{cinema, map[string]any{"first_image": img, "last_image": img, "reference_audio": wav, "resolution": "1080P"}},
		{cinema, map[string]any{"reference_images": []any{img, img}, "reference_audio": []any{wav, wav}, "metadata": map[string]any{"quality_level": "high", "style": "film", "tracking_id": "abc"}}},
		{legacy, map[string]any{"prompt": "test", "width": 3840.0, "height": 2160.0, "resolution": "4K"}},
		{"video-minimaxH3-fast-768p", map[string]any{"prompt": "test", "duration": 1.0}},
	} {
		tc.fields["model"] = tc.model
		assert.Nil(t, validateH3Variant(tc.model, tc.fields), tc.model)
	}

	for _, tc := range []struct {
		name, model string
		fields      map[string]any
	}{
		{"invalid suffix", "video-minimaxH3-fast-2k", map[string]any{}},
		{"conflicting suffix", legacy, map[string]any{"resolution": "768P"}},
		{"conflicting width", legacy, map[string]any{"width": 1920.0}},
		{"ignored dimensions", cinema, map[string]any{"height": 720.0}},
		{"unknown tier", fast, map[string]any{"resolution": "2K"}},
		{"null tier", cinema, map[string]any{"resolution": nil}},
		{"misplaced tier", fast, map[string]any{"metadata": map[string]any{"resolution": "4K"}}},
		{"misplaced frames", cinema, map[string]any{"metadata": map[string]any{"first_frame_image": img}}},
		{"quality", cinema, map[string]any{"metadata": map[string]any{"quality_level": "bad"}}},
		{"typo", fast, map[string]any{"resoluton": "4K"}},
		{"duration", cinema, map[string]any{"duration": "5"}},
		{"too long", fast, map[string]any{"duration": 15.1}},
		{"fps", fast, map[string]any{"fps": 23.5}},
		{"seed", fast, map[string]any{"seed": -1.0}},
		{"empty prompt", fast, map[string]any{"prompt": "  "}},
		{"large prompt", fast, map[string]any{"prompt": strings.Repeat("猫", 5001)}},
		{"count", cinema, map[string]any{"n": 2.0}},
		{"format", cinema, map[string]any{"response_format": "base64"}},
		{"unexpected frames", fast, map[string]any{"first_image": img}},
		{"empty media", fast, map[string]any{"image": ""}},
		{"single and frames", cinema, map[string]any{"image": img, "first_image": img}},
		{"mixed reference", cinema, map[string]any{"reference_images": []any{img}, "last_image": img}},
		{"empty array", cinema, map[string]any{"reference_images": []any{}}},
		{"nested image", cinema, map[string]any{"reference_images": []any{img, 42.0}}},
		{"audio count", fast, map[string]any{"reference_audio": []any{wav, wav, wav, wav}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tc.fields["model"] = tc.model
			if _, ok := tc.fields["prompt"]; !ok {
				tc.fields["prompt"] = "test"
			}
			issue := validateH3Variant(tc.model, tc.fields)
			require.NotNil(t, issue)
			assert.NotEmpty(t, issue.Code)
			assert.NotContains(t, issue.Message, img)
			assert.NotContains(t, issue.Message, "yingzuo")
		})
	}
}

func TestValidateSpeech(t *testing.T) {
	const model = "IndexTTS-2.5"
	const preset = `{"source":"preset","voice_id":"demo"}`
	const text = `"input":{"text":"你好"}`
	const voice = `"parameters":{"voice":` + preset + `}`
	for _, tc := range []struct {
		name, fields, invalid string
	}{
		{"preset", text + "," + voice, ""},
		{"legacy text and temporary asset", `"text":"你 🌍","parameters":{"voice":{"source":"asset","asset_id":"a"}}`, ""},
		{"custom with overrides", text + `,"parameters":{"voice":{"source":"custom","voice_id":"v"},"language":"ZH","speed":0,"auto_emotion":false,"emotion_strength":0,"emotion_vector":[0.1,0.7,0,0,0,0,0,0],"emotion_vector_mode":"mixed","pronunciations":[{"word":"行","kind":"pinyin","value":"hang2"}]}`, ""},
		{"unicode boundary", `"text":"你` + strings.Repeat("🌍", 1999) + `",` + voice, ""},
		{"missing text", voice, "input.text"},
		{"string input", `"input":"你好",` + voice, "input"},
		{"both text fields", text + `,"text":"ignored",` + voice, "text"},
		{"punctuation only", `"text":"！？",` + voice, "text"},
		{"too long", `"text":"` + strings.Repeat("你", 2001) + `",` + voice, "text"},
		{"no voice", text, "parameters.voice"},
		{"string voice", text + `,"parameters":{"voice":"alloy"}`, "parameters.voice"},
		{"unknown source", text + `,"parameters":{"voice":{"source":"private.example"}}`, "parameters.voice.source"},
		{"missing asset id", text + `,"parameters":{"voice":{"source":"asset"}}`, "parameters.voice.asset_id"},
		{"missing preset id", text + `,"parameters":{"voice":{"source":"preset"}}`, "parameters.voice.voice_id"},
		{"blank custom id", text + `,"parameters":{"voice":{"source":"custom","voice_id":" "}}`, "parameters.voice.voice_id"},
		{"top level voice", `"input":"你好","voice":"alloy"`, "voice"},
		{"unknown field", text + `,"parameters":{"voice":` + preset + `,"private.example":1}`, "*"},
		{"conflicting ids", text + `,"parameters":{"voice":{"source":"preset","voice_id":"id","asset_id":"id"}}`, "*"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var body map[string]any
			require.NoError(t, common.Unmarshal([]byte("{"+tc.fields+"}"), &body))
			body["model"] = model
			problem := validateSpeech(body)
			if tc.invalid == "" {
				require.Nil(t, problem)
				return
			}
			require.NotNil(t, problem)
			if tc.invalid != "*" {
				assert.Equal(t, tc.invalid, problem.Param)
			}
			assert.NotEmpty(t, problem.Code)
			assert.NotContains(t, problem.Message+problem.Param, "private.example")
		})
	}
}

func TestSpeechOptions(t *testing.T) {
	for _, tc := range []struct {
		name, options, invalid string
	}{
		{"normal rate", `"speed":1,"emotion_description":"calm"`, ""},
		{"lower rate", `"speed":0.5,"emotion_strength":1`, ""},
		{"upper rate", `"speed":2,"language":"EN"`, ""},
		{"bad rate", `"speed":0.49`, "speed"},
		{"rate type", `"speed":"1"`, "speed"},
		{"unknown language", `"language":"XX"`, "language"},
		{"emotion type", `"auto_emotion":0`, "auto_emotion"},
		{"strength", `"emotion_strength":1.01`, "emotion_strength"},
		{"missing manual mode", `"emotion_vector":[0.8,0,0,0,0,0,0,0]`, "emotion_vector"},
		{"bad weight", `"auto_emotion":false,"emotion_vector":[0.7,"0",0,0,0,0,0,0]`, "emotion_vector"},
		{"excess weight", `"auto_emotion":false,"emotion_vector":[0.7,0.2,0,0,0,0,0,0]`, "emotion_vector"},
		{"single mode", `"auto_emotion":false,"emotion_vector":[0.4,0.4,0,0,0,0,0,0],"emotion_vector_mode":"single"`, "emotion_vector_mode"},
		{"override kind", `"pronunciations":[{"word":"行","kind":"unknown","value":"hang2"}]`, "pronunciations[0].kind"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var body map[string]any
			require.NoError(t, common.Unmarshal([]byte(`{"model":"IndexTTS-2.5","input":{"text":"test"},"parameters":{"voice":{"source":"preset","voice_id":"id"},`+tc.options+"}}"), &body))
			problem := validateSpeech(body)
			if tc.invalid == "" {
				require.Nil(t, problem)
				return
			}
			require.NotNil(t, problem)
			assert.Equal(t, "parameters."+tc.invalid, problem.Param)
		})
	}
}

func TestMediaErrorsArePublic(t *testing.T) {
	require.NoError(t, i18n.Init())
	for _, tc := range []struct {
		status     int
		code       string
		wantStatus int
		wantCode   string
	}{
		{403, "insufficient_user_quota", 403, "insufficient_quota"},
		{403, "", 403, "permission_denied"},
		{400, "fail_to_fetch_task", 400, "task_rejected"},
		{401, "fail_to_fetch_task", 502, "model_service_error"},
		{429, "fail_to_fetch_task", 429, "rate_limit_exceeded"},
		{503, "get_channel_failed", 503, "model_unavailable"},
		{504, "sensitive", 504, "task_timeout"},
		{500, "sensitive", 500, "task_service_error"},
	} {
		t.Run(tc.wantCode, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest("POST", "/v1/video/generations", nil)
			c.Set(common.RequestIdKey, "public-id")
			c.Header(common.RequestIdKey, "public-id")
			c.Header(common.UpstreamRequestIdKey, "sensitive")
			c.Header("X-Provider", "sensitive")
			c.Header("Location", "https://sensitive.invalid/")
			protectMediaResponse(c)
			require.True(t, RespondTaskPluginError(c, &dto.TaskError{StatusCode: tc.status, Code: tc.code, Message: "sensitive", Data: "sensitive"}))
			var body struct {
				Error mediaProblem `json:"error"`
			}
			require.NoError(t, common.Unmarshal(w.Body.Bytes(), &body))
			assert.Equal(t, tc.wantStatus, w.Code)
			assert.Equal(t, tc.wantCode, body.Error.Code)
			assert.NotEmpty(t, body.Error.Message)
			assert.Equal(t, "public-id", body.Error.RequestID)
			assert.Equal(t, "public-id", w.Header().Get(common.RequestIdKey))
			assert.NotContains(t, w.Body.String(), "sensitive")
			for _, value := range w.Header() {
				assert.NotContains(t, strings.Join(value, " "), "sensitive")
			}
		})
	}
}

func TestMediaSubmissionValidation(t *testing.T) {
	require.NoError(t, i18n.Init())
	const path = "/v1/video/generations"
	plugin := compileTaskRoutePlugin(t, `
export const meta={apiVersion:1,key:"modelverse",name:"Media",version:"1.0.0",author:{name:"Test"},models:["MiniMax-H3","wan3.0-video"],fetchMode:"per_task",
routes:[{method:"POST",path:"/modelverse/v1/video/generations",type:"submit",decode:"submit",render:"created"}]};
export const native={submit(ctx){return {kind:"submit",model:ctx.body.value.model,requestBody:ctx.body.value}},created(ctx,task){return task}};
export function buildSubmitRequest(){return {url:"https://example.test/"}}
export function parseSubmitResponse(){return {taskId:"one"}}
export function buildQueryRequest(){return {url:"https://example.test/"}}
export function parseTaskResult(){return {status:"SUCCESS"}}
`)
	for _, tc := range []struct{ name, body, param string }{
		{"omitted", `{"model":"MiniMax-H3","prompt":"hi"}`, ""},
		{"top-level 2K", `{"model":"MiniMax-H3","prompt":"hi","resolution":"2K","duration":4}`, ""},
		{"nested 2K", `{"model":"MiniMax-H3","input":{"prompt":"hi"},"parameters":{"resolution":"2K","duration":"15"}}`, ""},
		{"frame pair", `{"model":"MiniMax-H3","prompt":"hi","input":{"first_image":"https://example.test/a","last_image":"https://example.test/b"}}`, ""},
		{"media with explicit zero and false", `{"model":"wan3.0-video","prompt":"hi","parameters":{"audio":false,"seed":0},"input":{"media":[{"type":"first_frame","url":"https://example.test/image"}]}}`, ""},
		{"misplaced", `{"model":"MiniMax-H3","prompt":"hi","metadata":{"resolution":"2K"}}`, "metadata.resolution"},
		{"typo", `{"model":"MiniMax-H3","prompt":"hi","parameters":{"resoluton":"2K"}}`, "parameters"},
		{"wrong tier", `{"model":"wan3.0-video","prompt":"hi","resolution":"2K"}`, "resolution"},
		{"null", `{"model":"MiniMax-H3","prompt":"hi","resolution":null}`, "resolution"},
		{"conflict", `{"model":"MiniMax-H3","prompt":"hi","resolution":"2K","parameters":{"resolution":"768P"}}`, "parameters.resolution"},
		{"repeated object", `{"model":"MiniMax-H3","prompt":"hi","parameters":{"resolution":"2K"},"parameters":{}}`, "body"},
		{"same escaped key", `{"model":"MiniMax-H3","prompt":"hi","parameters":{"resolution":"2K","resolut\u0069on":"768P"}}`, "body"},
		{"short", `{"model":"MiniMax-H3","prompt":"hi","duration":3}`, "duration"},
		{"invalid aspect", `{"model":"MiniMax-H3","prompt":"hi","aspect_ratio":"1:1"}`, "aspect_ratio"},
		{"extra image", `{"model":"MiniMax-H3","prompt":"hi","reference_image":"https://sensitive.invalid/img"}`, "reference_image"},
		{"missing URL", `{"model":"MiniMax-H3","input":{"content":[{"type":"text","text":"hi"},{"type":"image_url","role":"reference_image"}]}}`, "input.content[1].image_url.url"},
		{"wrong shape", `{"model":"MiniMax-H3","prompt":"hi","input":{"first_image":{}}}`, "input.first_image"},
		{"bad seed", `{"model":"wan3.0-video","prompt":"hi","parameters":{"seed":-1}}`, "parameters.seed"},
		{"bad audio", `{"model":"wan3.0-video","prompt":"hi","parameters":{"audio":"true"}}`, "parameters.audio"},
		{"invalid prompt", `{"model":"MiniMax-H3","prompt":""}`, "prompt"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			called := false
			r := gin.New()
			r.POST(path, RequestId(), pinTaskPluginRoute(plugin, 0), PrepareTaskPluginRoute(), func(c *gin.Context) { called = true; c.Status(204) })
			req := httptest.NewRequest("POST", path, strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if tc.param == "" {
				require.Equal(t, 204, w.Code, w.Body.String())
				assert.True(t, called)
				return
			}
			require.Equal(t, 400, w.Code, w.Body.String())
			assert.False(t, called)
			var body struct {
				Error mediaProblem `json:"error"`
			}
			require.NoError(t, common.Unmarshal(w.Body.Bytes(), &body))
			assert.Equal(t, tc.param, body.Error.Param)
			assert.NotEmpty(t, body.Error.RequestID)
			assert.Equal(t, w.Header().Get(common.RequestIdKey), body.Error.RequestID)
			assert.NotContains(t, w.Body.String(), "sensitive")
			if tc.name == "misplaced" {
				assert.Equal(t, "invalid_resolution", body.Error.Code)
				assert.Equal(t, []string{"768P", "2K"}, body.Error.Supported)
				assert.Contains(t, body.Error.Message, "metadata.resolution")
			}
		})
	}
}

func TestMediaGenericResolutionGuidance(t *testing.T) {
	require.NoError(t, i18n.Init())
	const path = "/v1/tasks/modelverse"
	for _, tc := range []struct {
		model, tier string
		choices     []string
	}{
		{"MiniMax-H3", "2K", []string{"768P", "2K"}},
		{"wan3.0-video", "1080P", []string{"480P", "720P", "1080P"}},
	} {
		t.Run(tc.model, func(t *testing.T) {
			for _, field := range []string{"metadata.resolution", "resolution"} {
				body := map[string]any{"model": tc.model, "input": map[string]any{"prompt": "test"}}
				if field == "metadata.resolution" {
					body["metadata"] = map[string]any{"resolution": tc.tier}
				} else {
					body["resolution"] = tc.tier
				}
				issue := validateMediaRequest("modelverse", path, body, true)
				require.NotNil(t, issue)
				assert.Equal(t, "invalid_resolution", issue.Code)
				assert.Equal(t, field, issue.Param)
				assert.Equal(t, tc.choices, issue.Supported)
				for _, lang := range []string{"en", "zh-CN", "zh-TW"} {
					c, _ := gin.CreateTestContext(httptest.NewRecorder())
					c.Request = httptest.NewRequest("POST", path, nil)
					c.Request.Header.Set("Accept-Language", lang)
					msg := issue.publicMessage(c)
					assert.Contains(t, msg, "parameters.resolution")
					assert.NotContains(t, msg, "modelverse")
					for _, tier := range tc.choices {
						assert.Contains(t, msg, tier)
					}
				}
			}
			corrected := map[string]any{"model": tc.model, "input": map[string]any{"prompt": "test"}, "parameters": map[string]any{"resolution": tc.tier}}
			assert.Nil(t, validateMediaRequest("modelverse", path, corrected, true))
		})
	}
}
