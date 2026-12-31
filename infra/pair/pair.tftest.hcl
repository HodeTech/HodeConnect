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
  values = { public_key = "keyA" }
}
override_data {
  target = data.hcloud_ssh_key.key["b"]
  values = { public_key = "keyB" }
}
