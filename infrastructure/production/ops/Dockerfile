# Backup, restore and monitoring scripts, with the tools they need.
# Same MongoDB version as docker-compose.yml, so its dumps always restore.
FROM mongo:7-jammy
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates curl restic tzdata && \
    rm -rf /var/lib/apt/lists/*
COPY --chmod=755 *.sh /usr/local/bin/
ENTRYPOINT []
CMD ["backup.sh"]
