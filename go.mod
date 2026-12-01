module github.com/eomecon/meerkat

go 1.27

require (
	github.com/eomecon/flytrap v0.0.0-20261130073850-a2dfd60699ef
	github.com/goplus/cobra v1.10.8
	github.com/goplus/yap v0.9.5
	github.com/robfig/cron/v3 v3.0.1
	github.com/surrealdb/surrealdb.go v1.8.0
)

require (
	github.com/fxamacker/cbor/v2 v2.9.2 // indirect
	github.com/gofrs/uuid v4.4.0+incompatible // indirect
	github.com/gorilla/websocket v1.5.3 // indirect
	github.com/qiniu/x v1.16.3 // indirect
	github.com/x448/float16 v0.8.4 // indirect
)

// 本地联调：firstboard、turnwatch 尚未发布版本，先指向工作区内的 flytrap。
replace github.com/eomecon/flytrap => ../flytrap
