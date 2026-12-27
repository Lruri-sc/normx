package service

import (
	"testing"

	"github.com/shirou/gopsutil/v4/disk"
)

// A Mac keeps the system and the data on two volumes of one disk. "/" is the small one, so going by
// it alone the panel called a disk with 4 GiB to spare 3 % full.
func TestDiskTakenIsWhatTheWholeDiskHasLost(t *testing.T) {
	const gib = uint64(1) << 30
	tests := []struct {
		name  string
		goos  string
		usage disk.UsageStat
		want  uint64
	}{
		{"volumes that share one disk", "darwin", disk.UsageStat{Total: 460 * gib, Used: 13 * gib, Free: 4 * gib}, 456 * gib},
		{"what is kept back for root is not taken", "linux", disk.UsageStat{Total: 100 * gib, Used: 40 * gib, Free: 55 * gib}, 40 * gib},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := diskTaken(tt.goos, &tt.usage); got != tt.want {
				t.Fatalf("diskTaken = %d GiB, want %d GiB", got/gib, tt.want/gib)
			}
		})
	}
}
