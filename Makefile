# Short names for run.sh, where every command is explained: `make help`.
.DEFAULT_GOAL := local-up

COMMANDS := local-up local-up-detached local-down local-logs local-status observe realtime-reload \
	lounge-dev contracts check test test-stack chaos-director chaos-box-office chaos-payments load-test measure-room help

.PHONY: $(COMMANDS)
$(COMMANDS):
	@bash run.sh $@
