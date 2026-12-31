mock_provider "hcloud" {
  mock_data "hcloud_image" {
    defaults = { type = "system", architecture = "x86", os_flavor = "ubuntu", os_version = "24.04", is_deprecated = false }
  }
  mock_data "hcloud_servers" {
    defaults = { servers = [] }
  }
  mock_resource "hcloud_placement_group" { defaults = { id = "91" } }
  mock_resource "hcloud_firewall" { defaults = { id = "461" } }
  mock_resource "hcloud_network" { defaults = { id = "77" } }
  mock_resource "hcloud_server" { defaults = { id = "992" } }
}
variables {
  project_id = "123"
  pair       = { project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }
}
run "empty_pair" {
  command = plan
  assert {
    condition     = length(hcloud_server.fresh) == 2 && length(hcloud_firewall.host["a"].rule) == 2 && length(hcloud_firewall.host["b"].rule) == 1 && alltrue([for s in hcloud_server.fresh : s.backups && s.delete_protection && s.rebuild_protection])
    error_message = "Wrong host count or missing protection."
  }
}
run "third" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 }, c = { name = "node-c", key_id = 333 } } }) }
  expect_failures = [var.pair]
}
run "broad" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { admin = "0.0.0.0/0" }) }
  expect_failures = [var.pair]
}
run "shared" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 111 } } }) }
  expect_failures = [var.pair]
}
run "cost" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { monthly_cents = 1600 }) }
  expect_failures = [var.pair]
}
run "wrong_project" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { project = "345" }) }
  expect_failures = [hcloud_network.private]
}
run "expired" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { expires = "2020-01-01T00:00:00Z" }) }
  expect_failures = [hcloud_network.private]
}
override_data {
  target = data.hcloud_ssh_key.key["a"]
  values = { public_key = "ssh-ed25519 keyA", labels = { service = "hodeconnect", project = "123", environment = "staging" } }
}
override_data {
  target = data.hcloud_ssh_key.key["b"]
  values = { public_key = "ssh-ed25519 keyB", labels = { service = "hodeconnect", project = "123", environment = "staging" } }
}

mock_provider "hcloud" {
  alias = "retain"
  mock_resource "hcloud_placement_group" { defaults = { id = "91" } }
  mock_resource "hcloud_server" { defaults = { id = "992" } }
  mock_data "hcloud_servers" {
    defaults = { servers = [{ id = 91, backup_window = "", datacenter = "hel1-dc2", ipv6_address = "", ipv6_network = "", network = [], placement_group_id = 52, name = "node-a", ipv4_address = "192.0.2.88", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = true, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] },
    { id = 92, backup_window = "", datacenter = "hel1-dc2", ipv6_address = "", ipv6_network = "", network = [], placement_group_id = 52, name = "node-b", ipv4_address = "192.0.2.89", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = true, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] }] }
  }
  mock_data "hcloud_image" {
    defaults = { type = "system", architecture = "x86", os_flavor = "ubuntu", os_version = "24.04", is_deprecated = false }
  }
  mock_resource "hcloud_firewall" { defaults = { id = "461" } }
  mock_resource "hcloud_network" { defaults = { id = "77" } }
}
override_data {
  target = data.hcloud_server.existing["a"]
  values = { name = "node-a", ipv4_address = "192.0.2.88", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = true, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] }
}
run "retain" {
  override_data {
    target = data.hcloud_server.existing["b"]
    values = { name = "node-b", ipv4_address = "192.0.2.89", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = true, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] }
  }


  command   = plan
  providers = { hcloud = hcloud.retain }
  variables { pair = { project = "123", environment = "staging", location = "hel1", mode = "retain", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111, id = 91 }, b = { name = "node-b", key_id = 222, id = 92 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" } }
  assert {
    condition     = length(hcloud_server.fresh) == 0 && length(hcloud_firewall_attachment.existing) == 2 && length(hcloud_server_network.private) == 2
    error_message = "Retained servers must never be provisioned twice."
  }
}
run "reject_split_placement" {
  override_data {
    target = data.hcloud_servers.project
    values = { servers = [{ id = 91, backup_window = "", datacenter = "hel1-dc2", ipv6_address = "", ipv6_network = "", network = [], placement_group_id = 52, name = "node-a", ipv4_address = "192.0.2.88", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = true, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] },
    { id = 92, backup_window = "", datacenter = "hel1-dc2", ipv6_address = "", ipv6_network = "", network = [], placement_group_id = 53, name = "node-b", ipv4_address = "192.0.2.89", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = true, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] }] }
  }
  override_data {
    target = data.hcloud_server.existing["b"]
    values = { name = "node-b", ipv4_address = "192.0.2.89", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = true, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] }
  }


  command   = plan
  providers = { hcloud = hcloud.retain }
  variables { pair = { project = "123", environment = "staging", location = "hel1", mode = "retain", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111, id = 91 }, b = { name = "node-b", key_id = 222, id = 92 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" } }
  expect_failures = [hcloud_network.private]
}
run "snapshot" {
  command = plan
  override_data {
    target = data.hcloud_image.os
    values = { type = "snapshot", architecture = "x86", os_flavor = "ubuntu", os_version = "24.04", is_deprecated = false }
  }
  expect_failures = [data.hcloud_image.os]
}
run "missing_backup" {
  command   = plan
  providers = { hcloud = hcloud.retain }
  variables { pair = { project = "123", environment = "staging", location = "hel1", mode = "retain", image_id = 44, same_host_risk = true, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111, id = 91 }, b = { name = "node-b", key_id = 222, id = 92 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" } }

  override_data {
    target = data.hcloud_server.existing["b"]

    values = { name = "node-b", ipv4_address = "192.0.2.89", image = "44", primary_disk_size = 40, location = "hel1", server_type = "cx23", delete_protection = true, rebuild_protection = true, backups = false, status = "running", labels = { service = "hodeconnect", project = "123", environment = "staging", owner = "sample" }, iso = "", rescue = "", firewall_ids = [] }
  }
  expect_failures = [data.hcloud_server.existing]
}
run "unexpected_existing" {
  command         = plan
  providers       = { hcloud = hcloud.retain }
  expect_failures = [hcloud_network.private]
}

run "carrier_nat" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { admin = "100.127.1.1/32" }) }
  expect_failures = [var.pair]
}

run "repeated_machine" {
  command = plan
  variables { pair = merge({ project = "123", environment = "staging", location = "hel1", mode = "fresh", image_id = 44, owner = "sample", network = "10.239.0.0/16", admin = "192.0.2.1/32", staff = "192.0.2.2/32", servers = { a = { name = "node-a", key_id = 111 }, b = { name = "node-b", key_id = 222 } }, monthly_cents = 1400, approved_cents = 1500, expires = "2099-01-01T00:00:00Z" }, { fresh_ids = { a = 91, b = 91 } }) }
  expect_failures = [var.pair]
}
