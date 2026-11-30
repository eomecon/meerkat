package source

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestParseSinaStocks(t *testing.T) {
	body := []byte(`[
		{"symbol":"sh600000","code":"600000","name":"浦发银行"},
		{"symbol":"sz000001","code":"000001","name":"平安银行"},
		{"symbol":"bj920000","code":"920000","name":"安徽凤凰"},
		{"symbol":"xx123456","code":"123456","name":"非法市场"}
	]`)

	stocks, err := parseSinaStocks(body)
	if err != nil {
		t.Fatalf("parseSinaStocks: %v", err)
	}
	if len(stocks) != 3 {
		t.Fatalf("want 3 stocks, got %d", len(stocks))
	}
	if stocks[0].Code != "600000" || stocks[0].Symbol != "sh600000" || stocks[0].Market != "sh" {
		t.Fatalf("unexpected first stock: %+v", stocks[0])
	}
	if stocks[1].Market != "sz" || stocks[2].Market != "bj" {
		t.Fatalf("unexpected markets: %+v", stocks)
	}
}

func TestParseSinaStocksNullPage(t *testing.T) {
	stocks, err := parseSinaStocks([]byte("null"))
	if err != nil {
		t.Fatalf("parseSinaStocks(null): %v", err)
	}
	if len(stocks) != 0 {
		t.Fatalf("want empty, got %d", len(stocks))
	}
}

func TestParseEastmoneyClassifications(t *testing.T) {
	body := []byte(`{"rc":0,"data":{"total":4,"diff":[
		{"f12":"600000","f100":"银行","f102":"上海板块","f103":"融资融券,沪股通,融资融券"},
		{"f12":"000001","f100":"-","f102":"","f103":"-"},
		{"f12":"bad","f100":"x","f102":"y","f103":"z"},
		{"f12":"300750","f100":"电池","f102":"福建板块","f103":""}
	]}}`)

	items, total, err := parseEastmoneyClassifications(body)
	if err != nil {
		t.Fatalf("parseEastmoneyClassifications: %v", err)
	}
	if total != 4 {
		t.Fatalf("total = %d, want 4", total)
	}
	if len(items) != 3 {
		t.Fatalf("want 3 valid rows, got %d", len(items))
	}
	if items[0].Code != "600000" || items[0].Industry != "银行" || items[0].Region != "上海板块" {
		t.Fatalf("unexpected first row: %+v", items[0])
	}
	if len(items[0].Concepts) != 2 || items[0].Concepts[0] != "融资融券" || items[0].Concepts[1] != "沪股通" {
		t.Fatalf("concepts should be split and deduplicated: %+v", items[0].Concepts)
	}
	if items[1].Code != "000001" || items[1].Industry != "" || items[1].Region != "" || len(items[1].Concepts) != 0 {
		t.Fatalf("placeholder values should be normalized: %+v", items[1])
	}
}

func TestParseEastmoneyClassificationsNullData(t *testing.T) {
	items, total, err := parseEastmoneyClassifications([]byte(`{"rc":0,"data":null}`))
	if err != nil {
		t.Fatalf("parseEastmoneyClassifications(null): %v", err)
	}
	if len(items) != 0 || total != 0 {
		t.Fatalf("want empty result, got %d items, total %d", len(items), total)
	}
}

func TestFetchClassificationsPaginates(t *testing.T) {
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		switch r.URL.Query().Get("pn") {
		case "1":
			_, _ = w.Write([]byte(`{"rc":0,"data":{"total":3,"diff":[
				{"f12":"600000","f100":"银行","f102":"上海板块","f103":"融资融券"},
				{"f12":"000001","f100":"银行","f102":"深圳板块","f103":"-"}
			]}}`))
		case "2":
			_, _ = w.Write([]byte(`{"rc":0,"data":{"total":3,"diff":[
				{"f12":"300750","f100":"电池","f102":"福建板块","f103":"储能"}
			]}}`))
		default:
			_, _ = w.Write([]byte(`{"rc":0,"data":null}`))
		}
	}))
	defer srv.Close()

	oldURL := eastmoneyClassifyURL
	eastmoneyClassifyURL = srv.URL + "?pn=%d&pz=%d"
	defer func() { eastmoneyClassifyURL = oldURL }()

	items, err := NewClient(5*time.Second, 0).FetchClassifications(context.Background())
	if err != nil {
		t.Fatalf("FetchClassifications: %v", err)
	}
	if hits != 2 {
		t.Fatalf("want 2 page requests, got %d", hits)
	}
	if len(items) != 3 {
		t.Fatalf("want 3 items, got %d", len(items))
	}
	if items[0].Code != "000001" || items[1].Code != "300750" || items[2].Code != "600000" {
		t.Fatalf("items should be sorted by code: %+v", items)
	}
}

func TestParseTencentBars(t *testing.T) {
	body := []byte(`{"code":0,"msg":"","data":{"sh600000":{"day":[
		["2026-11-27","10.690","10.550","10.720","10.440","798730.000",{"nd":"2025","FHcontent":"10派6.16元送1股"}],
		["2026-11-26","10.680","10.720","10.720","10.530","526041.000"],
		["2026-11-25","bad","10.670","10.790","10.520","717581.000"],
		["2026-11-24","10.620","10.690","10.750","10.450"]
	]}}}`)

	bars, err := parseTencentBars(body, "sh600000")
	if err != nil {
		t.Fatalf("parseTencentBars: %v", err)
	}
	if len(bars) != 2 {
		t.Fatalf("want 2 valid bars, got %d", len(bars))
	}
	last := bars[1]
	if last.Date != "2026-11-27" {
		t.Fatalf("bars not sorted ascending: %+v", bars)
	}
	if last.Open != 10.69 || last.Close != 10.55 || last.High != 10.72 || last.Low != 10.44 {
		t.Fatalf("unexpected OHLC: %+v", last)
	}
	if last.Volume != 798730 {
		t.Fatalf("unexpected volume: %v", last.Volume)
	}
}

func TestParseTencentBarsStarMarketVolume(t *testing.T) {
	body := []byte(`{"code":0,"msg":"","data":{"sh688981":{"day":[
		["2026-11-27","117.500","134.420","135.000","116.100","96836491.000"]
	]}}}`)
	bars, err := parseTencentBars(body, "sh688981")
	if err != nil {
		t.Fatalf("parseTencentBars: %v", err)
	}
	if len(bars) != 1 {
		t.Fatalf("want 1 bar, got %d", len(bars))
	}
	if bars[0].Volume != 968365 {
		t.Fatalf("科创板成交量应从股换算为手: %v", bars[0].Volume)
	}
}

func TestParseTencentBarsMissingSymbol(t *testing.T) {
	body := []byte(`{"code":0,"msg":"","data":{}}`)
	bars, err := parseTencentBars(body, "sh600000")
	if err != nil {
		t.Fatalf("parseTencentBars: %v", err)
	}
	if len(bars) != 0 {
		t.Fatalf("want empty, got %d", len(bars))
	}
}

func TestParseSinaBars(t *testing.T) {
	body := []byte(`/*<script>location.href='//sina.com';</script>*/ x([
		{"day":"2026-11-27","open":"10.690","high":"10.720","low":"10.440","close":"10.550","volume":"79873032"},
		{"day":"2026-11-26","open":"10.680","high":"10.720","low":"10.530","close":"10.720","volume":"52604111"},
		{"day":"bad","open":"10.680","high":"10.720","low":"10.530","close":"10.720","volume":"1"},
		{"day":"2026-11-25","open":"10.620","high":"10.500","low":"10.520","close":"10.510","volume":"71758100"}
	]);`)

	bars, err := parseSinaBars(body)
	if err != nil {
		t.Fatalf("parseSinaBars: %v", err)
	}
	if len(bars) != 2 {
		t.Fatalf("want 2 valid bars, got %d", len(bars))
	}
	last := bars[1]
	if last.Date != "2026-11-27" || last.Close != 10.55 {
		t.Fatalf("unexpected last bar: %+v", last)
	}
	if last.Volume != 798730.32 {
		t.Fatalf("volume should be converted from shares to lots: %v", last.Volume)
	}
}

func TestParseSinaBarsBadPayload(t *testing.T) {
	if _, err := parseSinaBars([]byte(`<html>blocked</html>`)); err == nil {
		t.Fatal("want error for non-JSONP payload")
	}
}

func TestSinaDataLen(t *testing.T) {
	if got := sinaDataLen(time.Time{}, time.Time{}, 121); got != 121 {
		t.Fatalf("want 121, got %d", got)
	}
	if got := sinaDataLen(time.Time{}, time.Time{}, 5000); got != maxSinaBars {
		t.Fatalf("want cap %d, got %d", maxSinaBars, got)
	}
	start := time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	end := time.Date(2026, 11, 28, 0, 0, 0, 0, time.UTC)
	if got := sinaDataLen(start, end, 0); got != 37 {
		t.Fatalf("want 37, got %d", got)
	}
}

func TestFetchDailyBarsFallsBackToSina(t *testing.T) {
	tencentHits := 0
	tencentSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tencentHits++
		w.WriteHeader(http.StatusNotImplemented)
		_, _ = w.Write([]byte("<html>waf</html>"))
	}))
	defer tencentSrv.Close()

	sinaSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`/*<script>location.href='//sina.com';</script>*/ x([
			{"day":"2026-11-27","open":"10.690","high":"10.720","low":"10.440","close":"10.550","volume":"79873032"}
		]);`))
	}))
	defer sinaSrv.Close()

	oldMain, oldBackup, oldNew, oldSina := tencentKlineURL, tencentKlineBackup, tencentNewKlineURL, sinaKlineURL
	tencentKlineURL = tencentSrv.URL + "?param=%s"
	tencentKlineBackup = tencentSrv.URL + "?param=%s"
	tencentNewKlineURL = tencentSrv.URL + "?param=%s"
	sinaKlineURL = sinaSrv.URL + "?symbol=%s&datalen=%d"
	defer func() {
		tencentKlineURL = oldMain
		tencentKlineBackup = oldBackup
		tencentNewKlineURL = oldNew
		sinaKlineURL = oldSina
	}()

	c := NewClient(5*time.Second, 0)
	bars, err := c.FetchDailyBars(context.Background(), "sz000001", time.Time{}, time.Time{}, 5)
	if err != nil {
		t.Fatalf("FetchDailyBars: %v", err)
	}
	if tencentHits != 3 {
		t.Fatalf("each of the 3 tencent endpoints should be tried once without retry, got %d requests", tencentHits)
	}
	if len(bars) != 1 || bars[0].Date != "2026-11-27" || bars[0].Volume != 798730.32 {
		t.Fatalf("unexpected fallback bars: %+v", bars)
	}
}

func TestRetryableStatus(t *testing.T) {
	for _, code := range []int{408, 429, 500, 502, 503, 504} {
		if !retryableStatus(code) {
			t.Fatalf("HTTP %d should be retryable", code)
		}
	}
	for _, code := range []int{200, 400, 404, 501} {
		if retryableStatus(code) {
			t.Fatalf("HTTP %d should not be retryable", code)
		}
	}
}

func TestValidSymbol(t *testing.T) {
	valid := []string{"sh600000", "sz000001", "bj920000"}
	for _, s := range valid {
		if !validSymbol(s) {
			t.Fatalf("%q should be valid", s)
		}
	}
	invalid := []string{"", "sh60000", "sh6000000", "xx600000", "sh60000a", "SH600000"}
	for _, s := range invalid {
		if validSymbol(s) {
			t.Fatalf("%q should be invalid", s)
		}
	}
}

func TestGroupBillboardSeats(t *testing.T) {
	buys := []emBillboardSeat{
		{TradeID: "1", Dept: "营业部A", Buy: 100},
		{TradeID: "1", Dept: "沪股通专用", Buy: 300},
		{TradeID: "1", Dept: "营业部B", Buy: 200},
	}
	sells := []emBillboardSeat{
		{TradeID: "1", Dept: "营业部C", Sell: 500},
		{TradeID: "1", Dept: "深股通专用", Sell: 700},
	}
	got := groupBillboardSeats(buys, sells)["1"]
	if len(got) != 5 {
		t.Fatalf("want 5 seats, got %d: %+v", len(got), got)
	}
	if got[0].Side != "buy" || got[0].Dept != "沪股通专用" || got[0].Rank != 1 || !got[0].Northbound {
		t.Fatalf("buy seats not sorted: %+v", got)
	}
	if got[2].Rank != 3 || got[2].Dept != "营业部A" {
		t.Fatalf("unexpected third buy seat: %+v", got[2])
	}
	if got[3].Side != "sell" || got[3].Dept != "深股通专用" || got[3].Rank != 1 || !got[3].Northbound {
		t.Fatalf("sell seats not sorted: %+v", got[3])
	}
}

func TestSecuCodeSymbol(t *testing.T) {
	cases := []struct{ secuCode, code, want string }{
		{"000158.SZ", "000158", "sz000158"},
		{"600000.SH", "600000", "sh600000"},
		{"920000.BJ", "920000", "bj920000"},
		{"", "", ""},
	}
	for _, tc := range cases {
		if got := secuCodeSymbol(tc.secuCode, tc.code); got != tc.want {
			t.Fatalf("secuCodeSymbol(%q) = %q, want %q", tc.secuCode, got, tc.want)
		}
	}
}
