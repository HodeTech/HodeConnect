terraform {
  required_version = ">= 1.11, < 2"
  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "1.72.0"
    }
  }
  backend "http" {}
}
# Token comes from the isolated project's runner. No provider credentials in plans.
provider "hcloud" {}
variable "installation" {
  type = object({
    environment    = string
    project        = string
    location       = string
    snapshot       = string
    network        = string
    monthly_cents  = number
    ceiling_cents  = number
    owner          = string
    approval_until = string
    sizes          = map(string)
  })
  validation {
    condition = (
      contains(["development", "staging", "production"], var.installation.environment) &&
      contains(["hel1", "fsn1", "nbg1"], var.installation.location) &&
      can(regex("^[1-9][0-9]*$", var.installation.snapshot)) &&
      can(regex("^[1-9][0-9]*$", var.installation.project)) &&
      can(regex("^10\\.[0-9]{1,3}\\.0\\.0/16$", var.installation.network)) &&
      can(cidrhost(var.installation.network, 2)) &&
      try(cidrhost(var.installation.network, 0) != "10.238.0.0", false) &&
      floor(var.installation.monthly_cents) == var.installation.monthly_cents &&
      floor(var.installation.ceiling_cents) == var.installation.ceiling_cents &&
      length(trimspace(var.installation.owner)) > 0 &&
      var.installation.monthly_cents > 0 && var.installation.monthly_cents <= var.installation.ceiling_cents &&
      toset(keys(var.installation.sizes)) == toset(["gateway", "panel", "application", "database"])
    )
    error_message = "Expected a scoped inventory and a funded four-node plan."
  }
}
locals {
  cfg    = var.installation
  hosts  = { gateway = 2, panel = 3, application = 4, database = 5 }
  labels = { environment = local.cfg.environment, project = local.cfg.project, service = "hodeconnect" }
}
resource "hcloud_network" "private" {
  name              = "hc-${local.cfg.environment}"
  ip_range          = local.cfg.network
  labels            = local.labels
  delete_protection = true
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = timecmp(local.cfg.approval_until, plantimestamp()) > 0
      error_message = "Refresh the budget, owner and teardown decision before provisioning."
    }
  }
}
resource "hcloud_network_subnet" "nodes" {
  network_id   = hcloud_network.private.id
  type         = "cloud"
  network_zone = "eu-central"
  ip_range     = cidrsubnet(local.cfg.network, 8, 1)
}
# The prebuilt host snapshot starts with a default-deny host firewall.
# Private access and egress come from the independently managed edge.
resource "hcloud_server" "node" {
  for_each           = local.hosts
  name               = "hc-${local.cfg.environment}-${each.key}"
  image              = local.cfg.snapshot
  server_type        = local.cfg.sizes[each.key]
  location           = local.cfg.location
  labels             = merge(local.labels, { role = each.key })
  delete_protection  = true
  rebuild_protection = true
  public_net {
    ipv4_enabled = false
    ipv6_enabled = false
  }
  network {
    network_id = hcloud_network.private.id
    ip         = cidrhost(hcloud_network_subnet.nodes.ip_range, each.value)
  }
  lifecycle {
    prevent_destroy = true
  }
}

# Private DNS and ingress handoff only. No secrets or public addresses.
output "private_inventory" {
  sensitive = true
  value = {
    project     = local.cfg.project
    environment = local.cfg.environment
    location    = local.cfg.location
    nodes = {
      for role, node in hcloud_server.node : role => {
        name = node.name
        ip   = one(node.network).ip
      }
    }
  }
}
