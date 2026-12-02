package web

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/eomecon/meerkat/internal/domain"
)

type fakeStore struct {
	overview     domain.Overview
	overviewErr  error
	page         domain.StockPage
	pageErr      error
	series       domain.KlineSeries
	klineErr     error
	screen       domain.ScreenPage
	screenErr    error
	firstBoard   domain.FirstBoardPage
	firstBoardErr error
	turnWatch    domain.TurnWatchPage
	turnWatchErr error
	billboard    domain.BillboardPage
	billboardErr error

	gotKeyword         string
	gotPage            int
	gotPageSize        int
	gotFilter          domain.MarketFilter
	gotCode            string
	gotDays            int
	gotScreenKind      string
	gotScreenLimit     int
	gotScreenTurn      bool
	gotScreenFilter    domain.MarketFilter
	gotFirstBoardTier  string
	gotFirstBoardLimit int
	gotFirstBoardFilter domain.MarketFilter
	gotTurnWatchGrade  string
	gotTurnWatchLimit  int
	gotTurnWatchFilter domain.MarketFilter
	gotBillboardNorth  bool
	gotBillboardFilter domain.MarketFilter
}

func (f *fakeStore) Overview(_ context.Context, filter domain.MarketFilter) (domain.Overview, error) {
	f.gotFilter = filter
	return f.overview, f.overviewErr
}

func (f *fakeStore) ListStocks(_ context.Context, keyword string, page, pageSize int, filter domain.MarketFilter) (domain.StockPage, error) {
	f.gotKeyword = keyword
	f.gotPage = page
	f.gotPageSize = pageSize
	f.gotFilter = filter
	return f.page, f.pageErr
}

func (f *fakeStore) Kline(_ context.Context, code string, days int) (domain.KlineSeries, error) {
	f.gotCode = code
	f.gotDays = days
	return f.series, f.klineErr
}

func (f *fakeStore) Screen(_ context.Context, kind string, turned bool, limit int, filter domain.MarketFilter) (domain.ScreenPage, error) {
	f.gotScreenKind = kind
	f.gotScreenTurn = turned
	f.gotScreenLimit = limit
	f.gotScreenFilter = filter
	return f.screen, f.screenErr
}

func (f *fakeStore) FirstBoard(_ context.Context, tier string, limit int, filter domain.MarketFilter) (domain.FirstBoardPage, error) {
	f.gotFirstBoardTier = tier
	f.gotFirstBoardLimit = limit
	f.gotFirstBoardFilter = filter
	return f.firstBoard, f.firstBoardErr
}

func (f *fakeStore) TurnWatch(_ context.Context, grade string, limit int, filter domain.MarketFilter) (domain.TurnWatchPage, error) {
	f.gotTurnWatchGrade = grade
	f.gotTurnWatchLimit = limit
	f.gotTurnWatchFilter = filter
	return f.turnWatch, f.turnWatchErr
}

func (f *fakeStore) Billboard(_ context.Context, northOnly bool, filter domain.MarketFilter) (domain.BillboardPage, error) {
	f.gotBillboardNorth = northOnly
	f.gotBillboardFilter = filter
	return f.billboard, f.billboardErr
}

func newTestServer(t *testing.T, market MarketService) *Server {
	t.Helper()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	server, err := New(market, logger, time.FixedZone("CST", 8*60*60))
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return server
}

func doRequest(t *testing.T, server *Server, method, target string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, target, nil)
	rec := httptest.NewRecorder()
	server.Handler().ServeHTTP(rec, req)
	return rec
}

func decodeJSON(t *testing.T, rec *httptest.ResponseRecorder, out any) {
	t.Helper()
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Fatalf("Content-Type = %q", ct)
	}
	if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
		t.Fatalf("decode response %q: %v", rec.Body.String(), err)
	}
}

func ptr[T any](v T) *T {
	return &v
}

func TestOverviewEndpoint(t *testing.T) {
	lastRun := time.Date(2026, 11, 29, 1, 3, 29, 0, time.UTC)
	st := &fakeStore{overview: domain.Overview{
		LatestDate: "2026-11-27",
		StockCount: 5580,
		Covered:    5575,
		Up:         5380,
		Down:       182,
		Flat:       13,
		Volume:     7668551580,
		Sync: domain.SyncSummary{
			Total:   5580,
			OK:      5575,
			Empty:   3,
			Error:   2,
			LastRun: lastRun,
			Errors: []domain.SyncError{{
				Code:     "000001",
				LastDate: "2026-11-26",
				Error:    "请求超时",
				LastRun:  lastRun,
			}},
		},
		Gainers: []domain.Mover{{Code: "920298", Name: "腾信精密", Symbol: "bj920298", Close: 93.08, Change: 21.48, PctChange: 30, Volume: 40041}},
		Losers:  []domain.Mover{{Code: "001219", Name: "青岛食品", Symbol: "sz001219", Close: 17.39, Change: -1.93, PctChange: -9.9896, Volume: 12345}},
		Signals: []domain.SignalRank{{
			Rank: 1, Code: "920298", Name: "腾信精密", Symbol: "bj920298", Industry: "专用设备",
			TradeDate: "2026-11-27", Direction: "buy", Score: 58.74, Alignment: 1, Close: 93.08, StopLoss: 73.88,
		}},
	}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/overview?filter=main")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if !st.gotFilter.MainBoardOnly {
		t.Fatal("overview should pass the main-board filter")
	}
	if got := rec.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q", got)
	}
	if got := rec.Header().Get("X-Frame-Options"); got != "DENY" {
		t.Fatalf("X-Frame-Options = %q", got)
	}
	if got := rec.Header().Get("Content-Security-Policy"); !strings.Contains(got, "default-src 'self'") {
		t.Fatalf("unexpected CSP: %q", got)
	}

	var body struct {
		LatestDate string              `json:"latest_date"`
		StockCount int                 `json:"stock_count"`
		Covered    int                 `json:"covered"`
		Up         int                 `json:"up"`
		Down       int                 `json:"down"`
		Flat       int                 `json:"flat"`
		Volume     int64               `json:"volume"`
		Sync       syncResponse        `json:"sync"`
		Gainers    []domain.Mover      `json:"gainers"`
		Losers     []domain.Mover      `json:"losers"`
		Signals    []domain.SignalRank `json:"signals"`
	}
	decodeJSON(t, rec, &body)

	if body.LatestDate != "2026-11-27" || body.StockCount != 5580 || body.Covered != 5575 {
		t.Fatalf("unexpected overview: %+v", body)
	}
	if body.Up != 5380 || body.Down != 182 || body.Flat != 13 || body.Volume != 7668551580 {
		t.Fatalf("unexpected breadth: %+v", body)
	}
	if body.Sync.LastRun != "2026-11-29 09:03:29" {
		t.Fatalf("sync last_run = %q", body.Sync.LastRun)
	}
	if len(body.Sync.Errors) != 1 || body.Sync.Errors[0].Code != "000001" {
		t.Fatalf("unexpected sync errors: %+v", body.Sync.Errors)
	}
	if body.Sync.Errors[0].LastRun != "2026-11-29 09:03:29" {
		t.Fatalf("sync error last_run = %q", body.Sync.Errors[0].LastRun)
	}
	if len(body.Gainers) != 1 || body.Gainers[0].PctChange != 30 {
		t.Fatalf("unexpected gainers: %+v", body.Gainers)
	}
	if len(body.Losers) != 1 || body.Losers[0].Code != "001219" {
		t.Fatalf("unexpected losers: %+v", body.Losers)
	}
	if len(body.Signals) != 1 || body.Signals[0].Code != "920298" || body.Signals[0].Score != 58.74 {
		t.Fatalf("unexpected signals: %+v", body.Signals)
	}
	if body.Signals[0].Rank != 1 || body.Signals[0].Direction != "buy" {
		t.Fatalf("unexpected signal ranking: %+v", body.Signals[0])
	}
}

func TestOverviewNilListsEncodeAsArrays(t *testing.T) {
	st := &fakeStore{overview: domain.Overview{LatestDate: "2026-11-27"}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/overview")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{`"gainers":[]`, `"losers":[]`, `"signals":[]`, `"errors":[]`} {
		if !strings.Contains(body, want) {
			t.Fatalf("body missing %s: %s", want, body)
		}
	}
}

func TestOverviewStoreError(t *testing.T) {
	st := &fakeStore{overviewErr: errors.New("boom")}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/overview")
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d", rec.Code)
	}
	var body errorResponse
	decodeJSON(t, rec, &body)
	if body.Error != "查询行情概览失败" {
		t.Fatalf("error = %q", body.Error)
	}
}

func TestOverviewRejectsNonGET(t *testing.T) {
	rec := doRequest(t, newTestServer(t, &fakeStore{}), http.MethodPost, "/api/overview")
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d", rec.Code)
	}
	if got := rec.Header().Get("Allow"); !strings.Contains(got, http.MethodGet) {
		t.Fatalf("Allow = %q", got)
	}
}

func TestStocksEndpoint(t *testing.T) {
	st := &fakeStore{page: domain.StockPage{
		Total:    5580,
		Page:     2,
		PageSize: 50,
		Items: []domain.StockQuote{{
			Code:      "000099",
			Symbol:    "sz000099",
			Name:      "中信海直",
			Market:    "sz",
			Industry:  "航空机场",
			Region:    "深圳板块",
			TradeDate: "2026-11-27",
			Close:     ptr(12.34),
			Change:    ptr(-0.56),
			PctChange: ptr(-4.34),
			Volume:    ptr(int64(123456)),
		}},
	}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet,
		"/api/stocks?q=%E5%B9%B3%E5%AE%89&page=2&page_size=50&filter=main")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if st.gotKeyword != "平安" || st.gotPage != 2 || st.gotPageSize != 50 {
		t.Fatalf("store args = %q %d %d", st.gotKeyword, st.gotPage, st.gotPageSize)
	}
	if !st.gotFilter.MainBoardOnly {
		t.Fatal("stocks should pass the main-board filter")
	}

	var body domain.StockPage
	decodeJSON(t, rec, &body)
	if body.Total != 5580 || body.Page != 2 || len(body.Items) != 1 {
		t.Fatalf("unexpected page: %+v", body)
	}
	item := body.Items[0]
	if item.Code != "000099" || item.Name != "中信海直" || item.Market != "sz" {
		t.Fatalf("unexpected item: %+v", item)
	}
	if item.Industry != "航空机场" || item.Region != "深圳板块" {
		t.Fatalf("unexpected classification: %+v", item)
	}
	if item.Close == nil || *item.Close != 12.34 || item.PctChange == nil || *item.PctChange != -4.34 {
		t.Fatalf("unexpected quote: %+v", item)
	}
	if item.Volume == nil || *item.Volume != 123456 {
		t.Fatalf("unexpected volume: %+v", item.Volume)
	}
}

func TestStocksValidation(t *testing.T) {
	longQuery := url.QueryEscape(strings.Repeat("中", 41))
	cases := []struct {
		name   string
		target string
	}{
		{"page_size too small", "/api/stocks?page_size=3"},
		{"page_size too large", "/api/stocks?page_size=201"},
		{"page zero", "/api/stocks?page=0"},
		{"page not number", "/api/stocks?page=abc"},
		{"query too long", "/api/stocks?q=" + longQuery},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			st := &fakeStore{}
			rec := doRequest(t, newTestServer(t, st), http.MethodGet, tc.target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if st.gotPage != 0 {
				t.Fatalf("store should not be called")
			}
		})
	}
}

func TestMarketFilterValidation(t *testing.T) {
	for _, target := range []string{"/api/overview?filter=foo", "/api/stocks?filter=foo"} {
		t.Run(target, func(t *testing.T) {
			st := &fakeStore{}
			rec := doRequest(t, newTestServer(t, st), http.MethodGet, target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if st.gotFilter.MainBoardOnly {
				t.Fatal("store should not be called with an invalid filter")
			}
		})
	}
}

func TestMarketFilterAll(t *testing.T) {
	for _, target := range []string{"/api/overview?filter=all", "/api/stocks?filter=all"} {
		t.Run(target, func(t *testing.T) {
			st := &fakeStore{}
			rec := doRequest(t, newTestServer(t, st), http.MethodGet, target)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if st.gotFilter.MainBoardOnly {
				t.Fatal("filter=all should not enable the main-board filter")
			}
		})
	}
}

func TestStocksNilItemsEncodeAsArray(t *testing.T) {
	st := &fakeStore{page: domain.StockPage{Total: 0, Page: 1, PageSize: 50}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/stocks?page_size=50")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("body = %s", rec.Body.String())
	}
}

func TestKlineEndpoint(t *testing.T) {
	st := &fakeStore{series: domain.KlineSeries{
		Code:     "600000",
		Symbol:   "sh600000",
		Name:     "浦发银行",
		Market:   "sh",
		Industry: "银行",
		Region:   "上海板块",
		Concepts: []string{"融资融券", "沪股通"},
		Items: []domain.KlinePoint{{
			Date:      "2026-11-27",
			Open:      10.69,
			High:      10.72,
			Low:       10.44,
			Close:     10.55,
			Volume:    798730,
			Change:    ptr(-0.17),
			PctChange: ptr(-1.5858),
		}},
		Signal: &domain.Signal{
			Direction: "buy",
			Score:     71.2,
			Alignment: 0.88,
			Ready:     true,
			Close:     10.55,
			ATR:       0.5,
			ATRPct:    4.74,
			StopLoss:  9.55,
			Votes:     []domain.SignalVote{{Indicator: "EMA", Value: 1.2, Score: 1, Weight: 1.5}},
		},
	}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/kline?code=sh600000&days=60")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if st.gotCode != "600000" || st.gotDays != 60 {
		t.Fatalf("store args = %q %d", st.gotCode, st.gotDays)
	}

	var body domain.KlineSeries
	decodeJSON(t, rec, &body)
	if body.Code != "600000" || body.Name != "浦发银行" || len(body.Items) != 1 {
		t.Fatalf("unexpected series: %+v", body)
	}
	if body.Industry != "银行" || body.Region != "上海板块" || len(body.Concepts) != 2 {
		t.Fatalf("unexpected classification: %+v", body)
	}
	if body.Items[0].Close != 10.55 || body.Items[0].Volume != 798730 {
		t.Fatalf("unexpected point: %+v", body.Items[0])
	}
	if body.Signal == nil || body.Signal.Direction != "buy" || len(body.Signal.Votes) != 1 {
		t.Fatalf("unexpected signal: %+v", body.Signal)
	}
}

func TestKlineDefaults(t *testing.T) {
	st := &fakeStore{series: domain.KlineSeries{Code: "600000"}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/kline?code=600000")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	if st.gotDays != 120 {
		t.Fatalf("days = %d", st.gotDays)
	}
	if !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("body = %s", rec.Body.String())
	}
}

func TestKlineErrors(t *testing.T) {
	t.Run("not found", func(t *testing.T) {
		st := &fakeStore{klineErr: domain.ErrNotFound}
		rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/kline?code=999999")
		if rec.Code != http.StatusNotFound {
			t.Fatalf("status = %d", rec.Code)
		}
		var body errorResponse
		decodeJSON(t, rec, &body)
		if body.Error != "股票不存在" {
			t.Fatalf("error = %q", body.Error)
		}
	})

	t.Run("store failure", func(t *testing.T) {
		st := &fakeStore{klineErr: errors.New("boom")}
		rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/kline?code=600000")
		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("status = %d", rec.Code)
		}
	})
}

func TestKlineValidation(t *testing.T) {
	cases := []string{
		"/api/kline",
		"/api/kline?code=abc",
		"/api/kline?code=6000000",
		"/api/kline?code=xx600000",
		"/api/kline?code=600000&days=0",
		"/api/kline?code=600000&days=701",
	}
	for _, target := range cases {
		t.Run(target, func(t *testing.T) {
			st := &fakeStore{}
			rec := doRequest(t, newTestServer(t, st), http.MethodGet, target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if st.gotCode != "" {
				t.Fatalf("store should not be called")
			}
		})
	}
}

func TestNormalizeCode(t *testing.T) {
	cases := []struct {
		in   string
		want string
		ok   bool
	}{
		{"600000", "600000", true},
		{"sh600000", "600000", true},
		{"SZ000001", "000001", true},
		{"bj920000", "920000", true},
		{" 600000 ", "600000", true},
		{"", "", false},
		{"60000", "", false},
		{"6000000", "", false},
		{"xx600000", "", false},
		{"60000a", "", false},
		{"sh60000", "", false},
	}
	for _, tc := range cases {
		got, ok := normalizeCode(tc.in)
		if got != tc.want || ok != tc.ok {
			t.Fatalf("normalizeCode(%q) = %q, %v; want %q, %v", tc.in, got, ok, tc.want, tc.ok)
		}
	}
}

func TestHealthAndStatic(t *testing.T) {
	server := newTestServer(t, &fakeStore{})

	rec := doRequest(t, server, http.MethodGet, "/api/health")
	if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != `{"status":"ok"}` {
		t.Fatalf("health = %d %s", rec.Code, rec.Body.String())
	}

	rec = doRequest(t, server, http.MethodGet, "/")
	if rec.Code != http.StatusOK {
		t.Fatalf("index status = %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
		t.Fatalf("index Content-Type = %q", ct)
	}
	index := rec.Body.String()
	for _, want := range []string{
		"Meerkat", "/app.js", "/style.css", "/vendor/echarts.min.js",
		`data-list="stocks"`, `data-list="movers"`, `data-list="billboard"`, `data-list="ranking"`, `data-list="screen"`,
		`id="panel-stocks"`, `id="panel-movers"`, `id="panel-billboard"`, `id="panel-ranking"`, `id="panel-screen"`,
		`id="billboard-modal"`, `id="north-toggle"`, `id="bb-chart"`, `id="bb-buy-seats"`,
	} {
		if !strings.Contains(index, want) {
			t.Fatalf("index missing %q", want)
		}
	}

	for _, asset := range []string{
		"/style.css", "/app.js", "/favicon.svg", "/vendor/echarts.min.js",
		"/js/api.js", "/js/model.js", "/js/view.js", "/js/presenter.js", "/js/kline-modal.js",
	} {
		rec = doRequest(t, server, http.MethodGet, asset)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s status = %d", asset, rec.Code)
		}
	}
}

func TestScreenEndpoint(t *testing.T) {
	st := &fakeStore{screen: domain.ScreenPage{
		TradeDate: "2026-11-27",
		Total:     2,
		Buckets:   []domain.ScreenBucket{{Kind: "absorb", Total: 2, Passed: 1}},
		Items: []domain.ScreenRank{{
			Rank: 1, Code: "600000", Name: "浦发银行", Symbol: "sh600000", Industry: "银行",
			TradeDate: "2026-11-27", Kind: "absorb", Pass: true, TurnedUp: true, ObvDiv: false, Close: 10.55, Pos: 0.2,
			VolRatio: 0.9, ATRPct: 2.1, AmpExpand: 1.1, ObvEff: 0.55, MA5Slope: 0.12, MA20Slope: 0.05,
		}},
	}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/screen?kind=absorb&limit=50&turned=1&filter=main")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if st.gotScreenKind != "absorb" || st.gotScreenLimit != 50 || !st.gotScreenTurn || !st.gotScreenFilter.MainBoardOnly {
		t.Fatalf("store args = %q %d %v %+v", st.gotScreenKind, st.gotScreenLimit, st.gotScreenTurn, st.gotScreenFilter)
	}

	var body domain.ScreenPage
	decodeJSON(t, rec, &body)
	if body.TradeDate != "2026-11-27" || body.Total != 2 || len(body.Buckets) != 1 {
		t.Fatalf("unexpected page: %+v", body)
	}
	if len(body.Items) != 1 || body.Items[0].Code != "600000" || !body.Items[0].Pass || !body.Items[0].TurnedUp {
		t.Fatalf("unexpected items: %+v", body.Items)
	}
}

func TestScreenDefaultsAndEmptyLists(t *testing.T) {
	st := &fakeStore{}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/screen")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	if st.gotScreenKind != "" || st.gotScreenLimit != 300 || st.gotScreenTurn {
		t.Fatalf("store args = %q %d %v", st.gotScreenKind, st.gotScreenLimit, st.gotScreenTurn)
	}
	body := rec.Body.String()
	for _, want := range []string{`"buckets":[]`, `"items":[]`} {
		if !strings.Contains(body, want) {
			t.Fatalf("body missing %s: %s", want, body)
		}
	}
}

func TestFirstBoardEndpoint(t *testing.T) {
	st := &fakeStore{firstBoard: domain.FirstBoardPage{
		TradeDate: "2026-12-01",
		Total:     2,
		Buckets: []domain.FirstBoardBucket{
			{Tier: "A", Total: 1, Passed: 1},
			{Tier: "C", Total: 1, Passed: 0},
		},
		Items: []domain.FirstBoardRank{{
			Rank: 1,
			FirstBoardSnapshot: domain.FirstBoardSnapshot{
				Code: "000831", TradeDate: "2026-12-01", Tier: "A", Quality: 7,
				Pattern: "small_turn", Pass: true, Score: 3.7e12, Close: 12.5,
				SectorLimitUps: 3, SectorMomentum5: 0.021, SectorBreadth: 0.55,
				Reasons: []string{"首板", "量价齐升"},
			},
			Name: "中国稀土", Symbol: "sz000831", Industry: "小金属",
		}},
	}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/firstboard?tier=a&limit=50&filter=main")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if st.gotFirstBoardTier != "A" || st.gotFirstBoardLimit != 50 || !st.gotFirstBoardFilter.MainBoardOnly {
		t.Fatalf("store args = %q %d %+v", st.gotFirstBoardTier, st.gotFirstBoardLimit, st.gotFirstBoardFilter)
	}

	var body domain.FirstBoardPage
	decodeJSON(t, rec, &body)
	if body.TradeDate != "2026-12-01" || body.Total != 2 || len(body.Buckets) != 2 {
		t.Fatalf("unexpected page: %+v", body)
	}
	if len(body.Items) != 1 {
		t.Fatalf("items = %+v", body.Items)
	}
	item := body.Items[0]
	if item.Code != "000831" || item.Name != "中国稀土" || item.Tier != "A" || !item.Pass || item.Quality != 7 {
		t.Fatalf("unexpected item: %+v", item)
	}
	if len(item.Reasons) != 2 {
		t.Fatalf("reasons = %+v", item.Reasons)
	}
}

func TestFirstBoardDefaultsAndEmptyLists(t *testing.T) {
	st := &fakeStore{}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/firstboard")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	if st.gotFirstBoardTier != "" || st.gotFirstBoardLimit != 300 || st.gotFirstBoardFilter.MainBoardOnly {
		t.Fatalf("store args = %q %d %+v", st.gotFirstBoardTier, st.gotFirstBoardLimit, st.gotFirstBoardFilter)
	}
	body := rec.Body.String()
	for _, want := range []string{`"buckets":[]`, `"items":[]`} {
		if !strings.Contains(body, want) {
			t.Fatalf("body missing %s: %s", want, body)
		}
	}
}

func TestFirstBoardValidation(t *testing.T) {
	for _, target := range []string{"/api/firstboard?tier=D", "/api/firstboard?limit=0", "/api/firstboard?filter=gem"} {
		t.Run(target, func(t *testing.T) {
			st := &fakeStore{}
			rec := doRequest(t, newTestServer(t, st), http.MethodGet, target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if st.gotFirstBoardLimit != 0 {
				t.Fatal("store should not be called")
			}
		})
	}
}

func TestTurnWatchEndpoint(t *testing.T) {
	st := &fakeStore{turnWatch: domain.TurnWatchPage{
		TradeDate:  "2026-12-01",
		LatestDate: "2026-12-02",
		Total:      2,
		Buckets: []domain.TurnWatchBucket{
			{Grade: "full", Total: 1, Passed: 1},
			{Grade: "near", Total: 1, Passed: 0},
		},
		Items: []domain.TurnWatchRank{{
			Rank: 1,
			TurnWatchSnapshot: domain.TurnWatchSnapshot{
				Code: "000786", TradeDate: "2026-12-01", Pass: true, Shape: 12, Quality: 9,
				Score: 169, Close: 15.2, Gain: 0.021, Volx: 2.38, Ext: 0.069,
				TurnDate: "2026-12-01", DaysSinceTurn: 0,
				Reasons: []string{"拐头日 2026-12-01"},
			},
			Name: "北新建材", Symbol: "sz000786", Industry: "装修建材",
		}},
	}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/turnwatch?grade=FULL&limit=50&filter=main")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if st.gotTurnWatchGrade != "full" || st.gotTurnWatchLimit != 50 || !st.gotTurnWatchFilter.MainBoardOnly {
		t.Fatalf("store args = %q %d %+v", st.gotTurnWatchGrade, st.gotTurnWatchLimit, st.gotTurnWatchFilter)
	}

	var body domain.TurnWatchPage
	decodeJSON(t, rec, &body)
	if body.TradeDate != "2026-12-01" || body.LatestDate != "2026-12-02" || body.Total != 2 || len(body.Buckets) != 2 {
		t.Fatalf("unexpected page: %+v", body)
	}
	if len(body.Items) != 1 {
		t.Fatalf("items = %+v", body.Items)
	}
	item := body.Items[0]
	if item.Code != "000786" || item.Name != "北新建材" || !item.Pass || item.Shape != 12 || item.Quality != 9 {
		t.Fatalf("unexpected item: %+v", item)
	}
}

func TestTurnWatchDefaultsAndEmptyLists(t *testing.T) {
	st := &fakeStore{}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/turnwatch")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	if st.gotTurnWatchGrade != "" || st.gotTurnWatchLimit != 300 || st.gotTurnWatchFilter.MainBoardOnly {
		t.Fatalf("store args = %q %d %+v", st.gotTurnWatchGrade, st.gotTurnWatchLimit, st.gotTurnWatchFilter)
	}
	body := rec.Body.String()
	for _, want := range []string{`"buckets":[]`, `"items":[]`} {
		if !strings.Contains(body, want) {
			t.Fatalf("body missing %s: %s", want, body)
		}
	}
}

func TestTurnWatchValidation(t *testing.T) {
	for _, target := range []string{"/api/turnwatch?grade=half", "/api/turnwatch?limit=0", "/api/turnwatch?filter=gem"} {
		t.Run(target, func(t *testing.T) {
			st := &fakeStore{}
			rec := doRequest(t, newTestServer(t, st), http.MethodGet, target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if st.gotTurnWatchLimit != 0 {
				t.Fatal("store should not be called")
			}
		})
	}
}

func TestBillboardEndpoint(t *testing.T) {
	st := &fakeStore{billboard: domain.BillboardPage{
		TradeDate: "2026-11-30",
		Total:     1,
		Items: []domain.Billboard{{
			TradeID: "1001", TradeDate: "2026-11-30", Code: "600000", Name: "浦发银行",
			Close: 10.5, PctChange: 10.02, TurnoverRate: 1.2, Reason: "日涨幅偏离值达到7%",
			BuyAmt: 1e8, SellAmt: 4e7, NetAmt: 6e7, Northbound: true,
			Seats: []domain.BillboardSeat{{Side: "buy", Rank: 1, Dept: "沪股通专用", Buy: 8e7, Northbound: true}},
		}},
	}}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/billboard?north=1&filter=main")

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if !st.gotBillboardNorth || !st.gotBillboardFilter.MainBoardOnly {
		t.Fatalf("store args = north %v filter %+v", st.gotBillboardNorth, st.gotBillboardFilter)
	}

	var body domain.BillboardPage
	decodeJSON(t, rec, &body)
	if body.TradeDate != "2026-11-30" || body.Total != 1 || len(body.Items) != 1 {
		t.Fatalf("unexpected page: %+v", body)
	}
	item := body.Items[0]
	if item.Code != "600000" || !item.Northbound || len(item.Seats) != 1 || !item.Seats[0].Northbound {
		t.Fatalf("unexpected item: %+v", item)
	}
}

func TestBillboardDefaultsAndEmptyLists(t *testing.T) {
	st := &fakeStore{}
	rec := doRequest(t, newTestServer(t, st), http.MethodGet, "/api/billboard")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	if st.gotBillboardNorth || st.gotBillboardFilter.MainBoardOnly {
		t.Fatalf("store args = north %v filter %+v", st.gotBillboardNorth, st.gotBillboardFilter)
	}
	if !strings.Contains(rec.Body.String(), `"items":[]`) {
		t.Fatalf("body = %s", rec.Body.String())
	}
}

func TestBillboardValidation(t *testing.T) {
	for _, target := range []string{"/api/billboard?north=yes", "/api/billboard?filter=gem"} {
		t.Run(target, func(t *testing.T) {
			rec := doRequest(t, newTestServer(t, &fakeStore{}), http.MethodGet, target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestScreenValidation(t *testing.T) {
	cases := []string{
		"/api/screen?limit=0",
		"/api/screen?limit=2001",
		"/api/screen?turned=yes",
		"/api/screen?kind=" + url.QueryEscape(strings.Repeat("类", 33)),
	}
	for _, target := range cases {
		t.Run(target, func(t *testing.T) {
			st := &fakeStore{}
			rec := doRequest(t, newTestServer(t, st), http.MethodGet, target)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if st.gotScreenLimit != 0 || st.gotScreenKind != "" {
				t.Fatal("store should not be called")
			}
		})
	}
}

func TestUnknownAPI(t *testing.T) {
	rec := doRequest(t, newTestServer(t, &fakeStore{}), http.MethodGet, "/api/unknown")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d", rec.Code)
	}
	var body errorResponse
	decodeJSON(t, rec, &body)
	if body.Error != "接口不存在" {
		t.Fatalf("error = %q", body.Error)
	}
	if got := rec.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q", got)
	}
}
