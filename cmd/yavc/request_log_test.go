// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRequestTracePreservesResponseAndFlush(t *testing.T) {
	for _, status := range []int{http.StatusOK, http.StatusFound, http.StatusNotFound} {
		recorder := httptest.NewRecorder()
		logTestRequests(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
			w.WriteHeader(status)
			_, _ = w.Write([]byte("invented body"))
			w.(http.Flusher).Flush()
		})).ServeHTTP(recorder, httptest.NewRequest("GET", "http://localhost/example", nil))
		if recorder.Code != status || recorder.Body.String() != "invented body" || !recorder.Flushed || recorder.Header().Get("Cross-Origin-Opener-Policy") != "same-origin-allow-popups" {
			t.Fatalf("response changed: %+v", recorder)
		}
	}
}
