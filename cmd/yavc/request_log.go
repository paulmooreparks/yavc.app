// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
package main

import (
	"log"
	"net/http"
	"sync/atomic"
	"time"
)

// logTestRequests is enabled only by -test-request-log. It records no request bodies or cookies.
func logTestRequests(next http.Handler) http.Handler {
	var sequence atomic.Uint64
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, started := sequence.Add(1), time.Now()
		log.Printf("request-trace arrival id=%d method=%s host=%q uri=%q", id, r.Method, r.Host, r.URL.RequestURI())
		trace := &testResponseLog{ResponseWriter: w, id: id}
		defer func() {
			if trace.status == 0 {
				trace.status = http.StatusOK
				log.Printf("request-trace status id=%d status=200 implicit=true", id)
			}
			log.Printf("request-trace finish id=%d status=%d bytes=%d elapsed=%s context=%v", id, trace.status, trace.bytes, time.Since(started), r.Context().Err())
		}()
		next.ServeHTTP(trace, r)
	})
}

type testResponseLog struct {
	http.ResponseWriter
	id     uint64
	status int
	bytes  int
}

func (w *testResponseLog) WriteHeader(status int) {
	w.ResponseWriter.WriteHeader(status)
	if w.status == 0 && status >= 200 {
		w.status = status
		log.Printf("request-trace status id=%d status=%d coop=%q length=%q", w.id, status, w.Header().Get("Cross-Origin-Opener-Policy"), w.Header().Get("Content-Length"))
	}
}

func (w *testResponseLog) Write(body []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	n, err := w.ResponseWriter.Write(body)
	w.bytes += n
	if err != nil {
		log.Printf("request-trace write-error id=%d error=%q", w.id, err)
	}
	return n, err
}

// Streaming handlers and ResponseController retain their documented interfaces.
func (w *testResponseLog) Flush() {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	_ = http.NewResponseController(w.ResponseWriter).Flush()
}

func (w *testResponseLog) Unwrap() http.ResponseWriter { return w.ResponseWriter }
