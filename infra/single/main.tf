terraform {
  required_version = ">= 1.11, < 2"
  required_providers {
    hcloud = { source = "hetznercloud/hcloud", version = "1.72.0" }
  }
  backend "http" {}
}
provider "hcloud" {}
variable "installation" {
  type = object({
    project        = string
    environment    = string
    location       = string
    network        = string
    owner          = string
    monthly_cents  = number
    ceiling_cents  = number
    approval_until = string
    size           = string
    mode           = string
    server_id      = optional(number)
    name           = string
    snapshot       = optional(string)
    staff          = string
    admin          = string
    link           = string
    product        = string
    egress         = string
  })
  validation {
    condition = (
      contains(["development", "staging", "production"], var.installation.environment) &&
      contains(["hel1", "fsn1", "nbg1"], var.installation.location) &&
      contains(["cx23", "cx33"], var.installation.size) &&
      can(regex("^[a-z][a-z0-9-]{0,47}$", var.installation.owner)) &&
      can(regex("^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$", var.installation.name)) &&
      floor(var.installation.monthly_cents) == var.installation.monthly_cents &&
      floor(var.installation.ceiling_cents) == var.installation.ceiling_cents &&
      can(regex("^[1-9][0-9]*$", var.installation.project)) &&
      var.installation.monthly_cents > 0 && var.installation.monthly_cents <= var.installation.ceiling_cents &&
      can(regex("^10\\.[0-9]{1,3}\\.0\\.0/16$", var.installation.network)) && can(cidrhost(var.installation.network, 2)) &&
      try(cidrhost(var.installation.network, 0) != "10.238.0.0" && format("%s/16", cidrhost(var.installation.network, 0)) == var.installation.network, false) &&
      (var.installation.product != null || var.installation.environment == "production") &&
      alltrue([for v in concat([var.installation.staff, var.installation.admin, var.installation.link, var.installation.egress], var.installation.product == null ? [] : [var.installation.product]) :
        try("${cidrhost(v, 0)}/32" == v && can(cidrnetmask(v)) &&
      !can(regex("^(0|10|127|169[.]254|172[.](1[6-9]|2[0-9]|3[01])|192[.]168|100[.](6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])|22[4-9]|2[3-5][0-9])[.]", v)), false)]) &&
      (var.installation.mode == "adopt" ? try(var.installation.server_id > 0 && floor(var.installation.server_id) == var.installation.server_id && var.installation.snapshot == null, false) :
      var.installation.mode == "new" && var.installation.server_id == null && can(regex("^[1-9][0-9]*$", var.installation.snapshot)))
    )
    error_message = "Expected one funded private installation with pinned VPN peers, egress relay and either a snapshot or a retained server."
  }
}
locals {
  cfg       = var.installation
  peers     = { for port, address in { 51820 = local.cfg.staff, 51821 = local.cfg.product, 51822 = local.cfg.link, 51823 = local.cfg.admin } : port => address if address != null }
  adopt     = local.cfg.mode == "adopt"
  labels    = { environment = local.cfg.environment, project = local.cfg.project, service = "hodeconnect" }
  server_id = local.adopt ? data.hcloud_server.existing[0].id : hcloud_server.fresh[0].id
}
# The retained VM has no resource address. It cannot be rebuilt by this module.
data "hcloud_server" "existing" {
  count = local.adopt ? 1 : 0
  id    = local.cfg.server_id
  lifecycle {
    postcondition {
      condition     = self.id == local.cfg.server_id && can(cidrnetmask("${self.ipv4_address}/32")) && self.server_type == local.cfg.size && self.name == local.cfg.name && self.location == local.cfg.location && self.delete_protection && self.rebuild_protection && coalesce(self.ipv6_address, "none") == "none" && self.primary_disk_size >= 40 && alltrue([for k, v in local.labels : try(self.labels[k] == v, false)])
      error_message = "Unexpected or unprotected server. Stop and reconcile the inventory."
    }
  }
}
resource "hcloud_network" "private" {
  name              = "hc-${local.cfg.environment}-single"
  ip_range          = local.cfg.network
  labels            = local.labels
  delete_protection = true
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = timecmp(local.cfg.approval_until, plantimestamp()) > 0
      error_message = "Renew the funded deployment decision."
    }
  }
}
resource "hcloud_network_subnet" "host" {
  lifecycle { prevent_destroy = true }
  network_id   = hcloud_network.private.id
  network_zone = "eu-central"
  type         = "cloud"
  ip_range     = cidrsubnet(local.cfg.network, 8, 1)
}
resource "hcloud_firewall" "vpn" {
  name   = "hc-${local.cfg.environment}-vpn"
  labels = local.labels
  dynamic "rule" {
    for_each = local.peers
    content {
      direction  = "in"
      protocol   = "udp"
      port       = rule.key
      source_ips = [rule.value]
    }
  }
  dynamic "rule" {
    for_each = local.peers
    content {
      direction       = "out"
      protocol        = "udp"
      port            = rule.key
      destination_ips = [rule.value]
    }
  }
  rule {
    direction       = "out"
    protocol        = "tcp"
    port            = "443"
    destination_ips = [local.cfg.egress]
  }
  lifecycle { prevent_destroy = true }
}
resource "hcloud_server" "fresh" {
  count              = local.adopt ? 0 : 1
  name               = local.cfg.name
  image              = local.cfg.snapshot
  server_type        = local.cfg.size
  location           = local.cfg.location
  labels             = local.labels
  firewall_ids       = [hcloud_firewall.vpn.id]
  delete_protection  = true
  rebuild_protection = true
  keep_disk          = true
  public_net {
    ipv4_enabled = true
    ipv6_enabled = false
  }
  lifecycle { prevent_destroy = true }
}
locals {
  reconciled = local.adopt ? (length(data.hcloud_server.existing[0].firewall_ids) <= 1 && alltrue([for id in data.hcloud_server.existing[0].firewall_ids : id == tonumber(hcloud_firewall.vpn.id)]) && alltrue([for n in data.hcloud_server.existing[0].network : n.network_id == tonumber(hcloud_network.private.id) && n.ip == cidrhost(hcloud_network_subnet.host.ip_range, 2) && length(n.alias_ips) == 0])) : true
}
resource "hcloud_firewall_attachment" "existing" {
  count       = local.adopt ? 1 : 0
  firewall_id = hcloud_firewall.vpn.id
  server_ids  = [local.server_id]
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = local.reconciled
      error_message = "Other attached firewalls require reconciliation before takeover."
    }
  }
}
resource "hcloud_server_network" "node" {
  server_id = local.server_id
  subnet_id = hcloud_network_subnet.host.id
  ip        = cidrhost(hcloud_network_subnet.host.ip_range, 2)
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = local.reconciled
      error_message = "Reconcile unexpected private networks and addresses before takeover."
    }
  }
}
output "private_inventory" {
  sensitive = true
  value     = { environment = local.cfg.environment, project = local.cfg.project, location = local.cfg.location, nodes = { for role in ["panel", "gateway", "application", "database"] : role => { name = local.cfg.name, ip = hcloud_server_network.node.ip } } }
}
