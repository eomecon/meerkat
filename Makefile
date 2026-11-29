BIN := bin/meerkat

.PHONY: build test run sync-full sync-incr clean

build:
	xgo build -o $(BIN) .

test:
	xgo test ./...

run: build
	./$(BIN) serve

sync-full: build
	./$(BIN) sync --mode full --days 120

sync-incr: build
	./$(BIN) sync --mode incr

clean:
	rm -rf bin
