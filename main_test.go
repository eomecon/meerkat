package main

import (
	"bytes"
	"testing"
)

func TestRootCommands(t *testing.T) {
	root := newRootCmd()
	if root.Name() != "meerkat" {
		t.Fatalf("root command = %q, want meerkat", root.Name())
	}
	if root.Version != version {
		t.Fatalf("root version = %q, want %q", root.Version, version)
	}

	for _, name := range []string{"sync", "serve", "version"} {
		cmd, _, err := root.Find([]string{name})
		if err != nil {
			t.Fatalf("find %q: %v", name, err)
		}
		if cmd.Name() != name {
			t.Fatalf("find %q returned %q", name, cmd.Name())
		}
	}
}

func TestSyncFlags(t *testing.T) {
	cmd, _, err := newRootCmd().Find([]string{"sync"})
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"mode", "days", "limit", "codes", "concurrency"} {
		if cmd.Flags().Lookup(name) == nil {
			t.Errorf("sync flag --%s is not registered", name)
		}
	}
	if got := cmd.Flags().Lookup("mode").DefValue; got != "incr" {
		t.Errorf("--mode default = %q, want incr", got)
	}

	if err := cmd.ParseFlags([]string{
		"--mode", "full", "--days", "30", "--limit", "2",
		"--codes", "600000,000001", "--concurrency", "3",
	}); err != nil {
		t.Fatal(err)
	}
	if v, _ := cmd.Flags().GetString("mode"); v != "full" {
		t.Errorf("--mode = %q, want full", v)
	}
	if v, _ := cmd.Flags().GetInt("days"); v != 30 {
		t.Errorf("--days = %d, want 30", v)
	}
	if v, _ := cmd.Flags().GetString("codes"); v != "600000,000001" {
		t.Errorf("--codes = %q", v)
	}
	if v, _ := cmd.Flags().GetInt("concurrency"); v != 3 {
		t.Errorf("--concurrency = %d, want 3", v)
	}
}

func TestServeFlags(t *testing.T) {
	cmd, _, err := newRootCmd().Find([]string{"serve"})
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{
		"cron", "days", "limit", "codes", "concurrency",
		"initial", "skip-holidays", "addr",
	} {
		if cmd.Flags().Lookup(name) == nil {
			t.Errorf("serve flag --%s is not registered", name)
		}
	}

	if err := cmd.ParseFlags([]string{
		"--addr", "0.0.0.0:9090", "--initial=false",
		"--skip-holidays=false", "--cron", "0 1 * * *",
	}); err != nil {
		t.Fatal(err)
	}
	if v, _ := cmd.Flags().GetString("addr"); v != "0.0.0.0:9090" {
		t.Errorf("--addr = %q", v)
	}
	if v, _ := cmd.Flags().GetBool("initial"); v {
		t.Error("--initial = true, want false")
	}
	if v, _ := cmd.Flags().GetBool("skip-holidays"); v {
		t.Error("--skip-holidays = true, want false")
	}
}

func TestVersionCommand(t *testing.T) {
	root := newRootCmd()
	var out bytes.Buffer
	root.SetOut(&out)
	root.SetErr(&out)
	root.SetArgs([]string{"version"})

	if err := root.Execute(); err != nil {
		t.Fatal(err)
	}
	want := "meerkat " + version + "\n"
	if got := out.String(); got != want {
		t.Fatalf("version output = %q, want %q", got, want)
	}
}

func TestUnknownCommand(t *testing.T) {
	root := newRootCmd()
	root.SetArgs([]string{"bogus"})
	root.SetOut(&bytes.Buffer{})
	root.SetErr(&bytes.Buffer{})

	if err := root.Execute(); err == nil {
		t.Fatal("unknown command returned nil error")
	}
}
