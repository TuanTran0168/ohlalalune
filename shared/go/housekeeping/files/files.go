// Package files removes old files, such as logs and exports, from one folder.
package files

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"time"

	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
)

func Kinds() housekeeping.Kinds {
	return housekeeping.Kinds{"files.delete": func(rule housekeeping.Rule) (housekeeping.Work, error) {
		var options struct {
			Folder string `yaml:"folder"`
			// Names is a pattern like `*.log`. It has no default: the folder may
			// hold more than what somebody wants to lose.
			Names string `yaml:"names"`
		}
		err := errors.Join(rule.NeedsAge(), rule.Options(&options))
		if !filepath.IsAbs(options.Folder) {
			err = errors.Join(err, errors.New("`folder` has to be a whole path"))
		}
		if _, problem := path.Match(options.Names, ""); problem != nil || options.Names == "" {
			err = errors.Join(err, errors.New("`names` has to be a pattern like *.log"))
		}
		return func(ctx context.Context, before time.Time) (int64, error) {
			return deleteFiles(ctx, options.Folder, options.Names, before)
		}, err
	}}
}

// deleteFiles looks at the folder itself and not at the folders in it. Through a
// root, nothing outside of it can be reached, by no link and no name.
func deleteFiles(ctx context.Context, folder, names string, before time.Time) (removed int64, err error) {
	root, err := os.OpenRoot(folder)
	if err != nil {
		return 0, err
	}
	defer root.Close()
	entries, err := fs.ReadDir(root.FS(), ".")
	for _, entry := range entries {
		if ctx.Err() != nil {
			return removed, errors.Join(err, ctx.Err())
		}
		if isMeant, _ := path.Match(names, entry.Name()); !isMeant || !entry.Type().IsRegular() {
			continue
		}
		information, problem := entry.Info()
		if problem == nil && information.ModTime().Before(before) {
			if problem = root.Remove(entry.Name()); problem == nil {
				removed++
			}
		}
		if problem != nil && !errors.Is(problem, fs.ErrNotExist) {
			err = errors.Join(err, fmt.Errorf("%s: %w", entry.Name(), problem))
		}
	}
	return removed, err
}
