ui = false
default_lease_ttl = "1h"
max_lease_ttl = "168h"
api_addr = "https://vault.hodeconnect.internal:8200"
cluster_addr = "https://127.0.0.1:8201"
storage "raft" {
  path = "/var/lib/hc-bao"
  node_id = "identity"
}
listener "tcp" {
  address = "127.0.0.1:8200"
  tls_cert_file = "/etc/hc/bao/cert.pem"
  tls_key_file = "/etc/hc/bao/key.pem"
  tls_min_version = "tls13"
}

# Configure both destinations before first unseal. No audit mutation via API.
audit "file" "hc-file" {
  options {
    file_path = "/var/log/hc-bao/access.json"
    mode = "0600"
    log_raw = "false"
  }
}
audit "syslog" "hc-syslog" {
  options {
    tag = "hc-audit"
    facility = "LOCAL5"
    log_raw = "false"
  }
}
