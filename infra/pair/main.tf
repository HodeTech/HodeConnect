terraform {
  required_version = "= 1.13.13"
  required_providers {
    hcloud = { source = "hetznercloud/hcloud", version = "1.72.0" }
  }
  backend "http" {}
  # Supply methods and keys from an independent TF_ENCRYPTION configuration.
  encryption {
    state { enforced = true }
    plan { enforced = true }
  }
}
provider "hcloud" {}
variable "project_id" {
  type        = string
  description = "Independent approved project identifier"
}
variable "pair" {
  type = object({
    project        = string
    environment    = string
    location       = string
    mode           = string
    image_id       = number
    owner          = string
    network        = string
    admin          = string
    staff          = string
    servers        = map(object({ name = string, key_id = number, id = optional(number) }))
    monthly_cents  = number
    approved_cents = number
    expires        = string
    same_host_risk = optional(bool, false)
    # Empty only for a new project. Pin the allocated IDs before the second plan.
    fresh_ids = optional(map(number), {})
  })
  validation {
    condition = (
      can(regex("^[1-9][0-9]{0,17}$", var.pair.project)) && contains(["production", "staging"], var.pair.environment) &&
      contains(["hel1", "fsn1", "nbg1"], var.pair.location) && contains(["fresh", "retain"], var.pair.mode) &&
      can(regex("^[a-z0-9-]{1,42}$", var.pair.owner)) && can(timecmp(var.pair.expires, var.pair.expires)) &&
      var.pair.monthly_cents > 0 && var.pair.monthly_cents <= var.pair.approved_cents && floor(var.pair.approved_cents) == var.pair.approved_cents && floor(var.pair.monthly_cents) == var.pair.monthly_cents &&
      var.pair.image_id > 0 && floor(var.pair.image_id) == var.pair.image_id &&
      try(startswith(var.pair.network, "10.") && var.pair.network != "10.238.0.0/16" && format("%s/16", cidrhost(var.pair.network, 0)) == var.pair.network, false) &&
      alltrue([for v in [var.pair.admin, var.pair.staff] : try(can(cidrnetmask(v)) && format("%s/32", cidrhost(v, 0)) == v && !can(regex("^(0|10|127|169[.]254|100[.](6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])|192[.]168|172[.](1[6-9]|2[0-9]|3[01])|22[4-9]|23[0-9]|24[0-9]|25[0-5])[.]", v)), false)]) &&
      (length(var.pair.fresh_ids) == 0 || (var.pair.mode == "fresh" && keys(var.pair.fresh_ids) == tolist(["a", "b"]) && length(distinct(values(var.pair.fresh_ids))) == 2 && alltrue([for id in values(var.pair.fresh_ids) : id > 0 && id == floor(id)]))) &&
      keys(var.pair.servers) == tolist(["a", "b"]) &&
      length(distinct([for s in var.pair.servers : lower(s.name)])) == 2 &&
      length(distinct([for s in var.pair.servers : s.key_id])) == 2 &&
      alltrue([for s in var.pair.servers : can(regex("^[A-Za-z][A-Za-z0-9-]{0,60}$", s.name)) && floor(s.key_id) == s.key_id && s.key_id > 0 && (var.pair.mode == "fresh" ? s.id == null : try(s.id > 0 && floor(s.id) == s.id, false))]) &&
      (var.pair.mode == "fresh" || length(distinct([for s in var.pair.servers : s.id])) == 2)
    )
    error_message = "Require two dedicated named CX23s, distinct keys and identities, single-client IPv4s, an approved network and cost."
  }
}
locals {
  c         = var.pair
  retain    = local.c.mode == "retain"
  tags      = { service = "hodeconnect", environment = local.c.environment, project = local.c.project, owner = local.c.owner }
  prefix    = "hc-${local.c.environment}-pair"
  addresses = { a = cidrhost(cidrsubnet(local.c.network, 8, 1), 2), b = cidrhost(cidrsubnet(local.c.network, 8, 1), 3) }
}
data "hcloud_image" "os" {
  id = local.c.image_id
  lifecycle {
    postcondition {
      condition     = self.type == "system" && self.architecture == "x86" && self.os_flavor == "ubuntu" && self.os_version == "24.04" && !self.is_deprecated
      error_message = "Only an approved Ubuntu 24.04 x86 system image is supported."
    }
  }
}
data "hcloud_ssh_key" "key" {
  for_each = local.c.servers
  id       = each.value.key_id
  lifecycle {
    postcondition {
      condition     = self.id == each.value.key_id && can(regex("^ssh-ed25519 +[^ ]+", self.public_key)) && try(self.labels["project"] == var.project_id && self.labels["environment"] == local.c.environment && self.labels["service"] == "hodeconnect", false)
      error_message = "Bind the two independent SSH key IDs to the approved project and environment."
    }
  }
}
data "hcloud_servers" "project" {}
data "hcloud_server" "existing" {
  for_each = local.retain ? local.c.servers : {}
  id       = each.value.id
  lifecycle {
    postcondition {
      condition = (
        self.id == each.value.id && self.name == each.value.name && self.location == local.c.location && self.server_type == "cx23" && self.primary_disk_size >= 40 &&
        self.backups && self.delete_protection && self.rebuild_protection && can(cidrnetmask("${self.ipv4_address}/32")) &&
        contains([tostring(local.c.image_id), data.hcloud_image.os.name], self.image) &&
        coalesce(self.iso, "none") == "none" && coalesce(self.rescue, "none") == "none" &&
        self.status == "running" && alltrue([for k, v in local.tags : try(self.labels[k] == v, false)])
      )
      error_message = "Existing machine differs. Do not replace it. Check identity, project, backups, protection and placement."
    }
  }
}
resource "hcloud_network" "private" {
  name              = local.prefix
  ip_range          = local.c.network
  labels            = local.tags
  delete_protection = true
  lifecycle {
    prevent_destroy = true
    precondition {
      condition = (
        var.project_id == local.c.project && timecmp(local.c.expires, plantimestamp()) > 0 &&
        length(distinct([for k in data.hcloud_ssh_key.key : try(sha256(regex("^ssh-ed25519 +([^ ]+)", k.public_key)[0]), "")])) == 2 &&
        (local.retain ? toset([for x in data.hcloud_servers.project.servers : tonumber(x.id)]) == toset([for x in local.c.servers : x.id]) :
          ((length(data.hcloud_servers.project.servers) == 0 && length(local.c.fresh_ids) == 0) || (
            alltrue([for k, s in local.c.servers : try(one([for x in data.hcloud_servers.project.servers : x.id if x.name == s.name]) == local.c.fresh_ids[k], false)]) &&
            length(data.hcloud_servers.project.servers) == 2 &&
            toset([for x in data.hcloud_servers.project.servers : x.name]) == toset([for x in local.c.servers : x.name]) &&
            alltrue([for x in data.hcloud_servers.project.servers : x.location == local.c.location && x.server_type == "cx23" && x.backups && x.delete_protection && x.rebuild_protection && alltrue([for k, v in local.tags : try(x.labels[k] == v, false)])])
        ))) &&
        (!local.retain || local.c.same_host_risk || (alltrue([for x in data.hcloud_servers.project.servers : try(x.placement_group_id > 0, false)]) && length(distinct([for x in data.hcloud_servers.project.servers : x.placement_group_id])) == 1))
      )
      error_message = "Unexpected project inventory, placement, duplicate key or expired approval."
    }
  }
}
resource "hcloud_network_subnet" "pair" {
  network_id   = hcloud_network.private.id
  network_zone = "eu-central"
  type         = "cloud"
  ip_range     = cidrsubnet(local.c.network, 8, 1)
  lifecycle { prevent_destroy = true }
}
resource "hcloud_placement_group" "spread" {
  count      = local.retain ? 0 : 1
  name       = local.prefix
  type       = "spread"
  labels     = local.tags
  depends_on = [hcloud_network.private]
  lifecycle { prevent_destroy = true }
}
resource "hcloud_firewall" "host" {
  for_each = local.c.servers
  name     = "${local.prefix}-${each.key}"
  labels   = local.tags
  dynamic "rule" {
    for_each = each.key == "a" ? { "51820" = local.c.staff, "51823" = local.c.admin } : { "51823" = local.c.admin }
    content {
      protocol   = "udp"
      direction  = "in"
      port       = rule.key
      source_ips = [rule.value]
    }
  }
  depends_on = [hcloud_network.private]
  lifecycle { prevent_destroy = true }
}
resource "hcloud_server" "fresh" {
  for_each           = local.retain ? {} : local.c.servers
  name               = each.value.name
  image              = tostring(data.hcloud_image.os.id)
  server_type        = "cx23"
  location           = local.c.location
  ssh_keys           = [data.hcloud_ssh_key.key[each.key].id]
  labels             = local.tags
  firewall_ids       = [hcloud_firewall.host[each.key].id]
  placement_group_id = hcloud_placement_group.spread[0].id
  backups            = true
  delete_protection  = true
  rebuild_protection = true
  keep_disk          = true
  public_net {
    ipv4_enabled = true
    ipv6_enabled = false
  }
  lifecycle {
    prevent_destroy = true
    postcondition {
      condition     = length(local.c.fresh_ids) == 0 || try(tonumber(self.id) == local.c.fresh_ids[each.key], false)
      error_message = "Managed server differs from the independently recorded machine."
    }
  }
}
locals {
  nodes = local.retain ? { for k, s in data.hcloud_server.existing : k => s.id } : { for k, s in hcloud_server.fresh : k => tonumber(s.id) }
  clean = { for k, s in data.hcloud_server.existing : k => (alltrue([for id in s.firewall_ids : id == tonumber(hcloud_firewall.host[k].id)]) && alltrue([for n in s.network : n.network_id == tonumber(hcloud_network.private.id) && n.ip == local.addresses[k] && length(n.alias_ips) == 0])) }
}
resource "hcloud_firewall_attachment" "existing" {
  for_each    = local.retain ? local.c.servers : {}
  firewall_id = hcloud_firewall.host[each.key].id
  server_ids  = [each.value.id]
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = local.clean[each.key]
      error_message = "Reconcile other networks and firewall bindings before proceeding."
    }
  }
}
resource "hcloud_server_network" "private" {
  for_each  = local.nodes
  server_id = each.value
  subnet_id = hcloud_network_subnet.pair.id
  ip        = local.addresses[each.key]
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = lookup(local.clean, each.key, true)
      error_message = "Unexpected existing attachment."
    }
  }
}
output "pair_inventory" {
  sensitive = true
  value     = { project = local.c.project, environment = local.c.environment, location = local.c.location, nodes = { for k, id in local.nodes : k => { id = id, name = local.c.servers[k].name, ip = hcloud_server_network.private[k].ip } } }
}
