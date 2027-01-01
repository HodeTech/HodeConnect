# Ubuntu 24.04, pinned by digest.
FROM ubuntu@sha256:d78ab76437b1afc5f01e223d6bf0172763f404bb166441328845adbef44518cb
RUN apt-get update -qq && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      age \
      dnsmasq-base \
      haproxy \
      nftables \
      openssh-server \
      systemd \
      wireguard-tools >/dev/null && \
    rm -f /etc/ssh/ssh_host_* && rm -rf /var/lib/apt/lists/*
USER nobody
