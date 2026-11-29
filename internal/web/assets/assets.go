package assets

import "embed"

// FS 包含编译进二进制的静态页面资源。
//
//go:embed static
var FS embed.FS
