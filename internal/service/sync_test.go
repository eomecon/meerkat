package service

import (
	"testing"

	"github.com/eomecon/meerkat/internal/domain"
)

func bars(closes ...float64) []domain.Bar {
	dates := []string{"2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"}
	out := make([]domain.Bar, 0, len(closes))
	for i, c := range closes {
		out = append(out, domain.Bar{
			Date:   dates[i],
			Open:   c,
			High:   c,
			Low:    c,
			Close:  c,
			Volume: 1000,
		})
	}
	return out
}

func TestBuildRowsFull(t *testing.T) {
	rows := BuildRows(bars(10, 11, 12), ModeFull, 2, "", "")
	if len(rows) != 2 {
		t.Fatalf("want 2 rows, got %d", len(rows))
	}
	if rows[0].Date != "2026-11-25" || rows[1].Date != "2026-11-26" {
		t.Fatalf("unexpected dates: %+v", rows)
	}
	if rows[0].Change == nil || *rows[0].Change != 1 {
		t.Fatalf("first row change should be 1: %+v", rows[0].Change)
	}
	if rows[1].PctChange == nil || *rows[1].PctChange != 9.0909 {
		t.Fatalf("second row pct_change should be 9.0909: %+v", rows[1].PctChange)
	}
}

func TestBuildRowsFullFewerThanDays(t *testing.T) {
	rows := BuildRows(bars(10, 11), ModeFull, 120, "", "")
	if len(rows) != 2 {
		t.Fatalf("want 2 rows, got %d", len(rows))
	}
	if rows[0].Change != nil {
		t.Fatalf("first row change should be nil without predecessor: %+v", *rows[0].Change)
	}
	if rows[1].Change == nil || *rows[1].Change != 1 {
		t.Fatalf("second row change should be 1: %+v", rows[1].Change)
	}
}

func TestBuildRowsIncremental(t *testing.T) {
	rows := BuildRows(bars(10, 11, 12), ModeIncr, 120, "2026-11-25", "")
	if len(rows) != 2 {
		t.Fatalf("want 2 rows, got %d", len(rows))
	}
	if rows[0].Date != "2026-11-25" || rows[1].Date != "2026-11-26" {
		t.Fatalf("unexpected dates: %+v", rows)
	}
	if rows[0].Change == nil || *rows[0].Change != 1 {
		t.Fatalf("last date row should be recomputed using previous bar: %+v", rows[0].Change)
	}
}

func TestBuildRowsDropToday(t *testing.T) {
	rows := BuildRows(bars(10, 11, 12), ModeFull, 2, "", "2026-11-26")
	if len(rows) != 2 {
		t.Fatalf("want 2 rows, got %d", len(rows))
	}
	if rows[0].Date != "2026-11-24" || rows[1].Date != "2026-11-25" {
		t.Fatalf("today's bar should be dropped: %+v", rows)
	}
}

func TestBuildRowsIncrementalNoPrior(t *testing.T) {
	rows := BuildRows(bars(10, 11, 12), ModeIncr, 2, "", "")
	if len(rows) != 2 {
		t.Fatalf("want 2 rows, got %d", len(rows))
	}
	if rows[0].Date != "2026-11-25" || rows[1].Date != "2026-11-26" {
		t.Fatalf("unexpected dates: %+v", rows)
	}
}

func TestSelectStocks(t *testing.T) {
	stocks := []domain.Stock{
		{Code: "000001", Symbol: "sz000001"},
		{Code: "600000", Symbol: "sh600000"},
		{Code: "920000", Symbol: "bj920000"},
	}

	got := selectStocks(stocks, []string{"600000", "BJ920000"}, 0)
	if len(got) != 2 || got[0].Code != "600000" || got[1].Code != "920000" {
		t.Fatalf("unexpected filter result: %+v", got)
	}

	got = selectStocks(stocks, nil, 2)
	if len(got) != 2 || got[1].Code != "600000" {
		t.Fatalf("unexpected limit result: %+v", got)
	}
}

func TestApplyClassifications(t *testing.T) {
	stocks := []domain.Stock{
		{Code: "000001", Symbol: "sz000001", Name: "平安银行", Market: "sz"},
		{Code: "600000", Symbol: "sh600000", Name: "浦发银行", Market: "sh"},
	}
	items := []domain.StockClassification{
		{Code: "600000", Industry: "银行", Region: "上海板块", Concepts: []string{"融资融券"}},
		{Code: "999999", Industry: "未知"},
		{Code: "000001", Industry: "银行", Region: "深圳板块"},
	}

	got := applyClassifications(stocks, items)
	if len(got) != 2 {
		t.Fatalf("want 2 classified stocks, got %d", len(got))
	}
	if got[0].Code != "600000" || got[0].Name != "浦发银行" || got[0].Industry != "银行" {
		t.Fatalf("stock basics should be preserved: %+v", got[0])
	}
	if len(got[0].Concepts) != 1 || got[0].Concepts[0] != "融资融券" {
		t.Fatalf("unexpected concepts: %+v", got[0].Concepts)
	}
	if got[1].Code != "000001" || got[1].Region != "深圳板块" {
		t.Fatalf("unexpected second stock: %+v", got[1])
	}
}

func TestParseMode(t *testing.T) {
	for _, raw := range []string{"full", "FULL", "all"} {
		m, err := ParseMode(raw)
		if err != nil || m != ModeFull {
			t.Fatalf("ParseMode(%q) = %v, %v", raw, m, err)
		}
	}
	for _, raw := range []string{"incr", "incremental", "inc"} {
		m, err := ParseMode(raw)
		if err != nil || m != ModeIncr {
			t.Fatalf("ParseMode(%q) = %v, %v", raw, m, err)
		}
	}
	if _, err := ParseMode("bad"); err == nil {
		t.Fatal("ParseMode(bad) should fail")
	}
}
