package middleware

import (
	"bytes"
	"compress/gzip"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

// GzipStatic serves a static route's "*filepath" from a gzip copy made once per
// file, so a stalled download holds shared bytes instead of its own compressor.
func GzipStatic(files fs.FS) gin.HandlerFunc {
	var compressed sync.Map // name -> func() *gzipCopy
	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			return
		}
		c.Writer.Header().Add("Vary", "Accept-Encoding")
		if !strings.Contains(c.GetHeader("Accept-Encoding"), "gzip") {
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+c.Param("filepath")), "/")
		// Only names that exist get an entry, so requests cannot grow the map.
		info, err := fs.Stat(files, name)
		if err != nil || info.IsDir() {
			return
		}
		once, _ := compressed.LoadOrStore(name, sync.OnceValue(func() *gzipCopy {
			return gzipFile(files, name)
		}))
		file := once.(func() *gzipCopy)()
		if file == nil {
			return
		}
		c.Header("Content-Type", file.contentType)
		c.Header("Content-Encoding", "gzip")
		// ServeContent leaves Content-Length unset once Content-Encoding is present.
		c.Header("Content-Length", strconv.Itoa(len(file.body)))
		http.ServeContent(c.Writer, c.Request, name, info.ModTime(), bytes.NewReader(file.body))
		c.Abort()
	}
}

// gzipCopy is a compressed file with the type of what is inside: ServeContent would
// guess an unlisted one from the compressed bytes.
type gzipCopy struct {
	body        []byte
	contentType string
}

// gzipFile returns the file compressed, or nil to leave it to the static route.
func gzipFile(files fs.FS, name string) *gzipCopy {
	raw, err := fs.ReadFile(files, name)
	if err != nil {
		return nil
	}
	var buf bytes.Buffer
	zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	if _, err := zw.Write(raw); err != nil {
		return nil
	}
	if err := zw.Close(); err != nil {
		return nil
	}
	contentType := mime.TypeByExtension(path.Ext(name))
	if contentType == "" {
		contentType = http.DetectContentType(raw)
	}
	return &gzipCopy{body: buf.Bytes(), contentType: contentType}
}
