# Short names for run.sh, where every command is explained: `make help`.
.DEFAULT_GOAL := help

COMMANDS := start start-essential seed seed-evening stop status logs observe realtime-reload \
	lounge-dev contracts check test test-stack chaos-director chaos-box-office load-test measure-room help

.PHONY: $(COMMANDS)
$(COMMANDS):
	@bash run.sh $@
