mock_provider "hcloud" {
  mock_resource "hcloud_network" {
    defaults = { id = "123" }
  }
  mock_resource "hcloud_firewall" {
    defaults = { id = "444" }
  }
  mock_resource "hcloud_server" {
    defaults = { id = "321" }
  }
  mock_data "hcloud_server" {
    defaults = { name = "fixture", location = "hel1", delete_protection = true, rebuild_protection = true, server_type = "cx23" }
  }
}
variables {
  installation = { environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }
}
run "retain" {
  command = plan
  assert {
    condition     = length(hcloud_server.fresh) == 0 && length(hcloud_firewall_attachment.existing) == 1 && length(output.private_inventory.nodes) == 4 && length(hcloud_firewall.vpn.rule) == 3
    error_message = "Must keep the retained host."
  }
}
run "fresh" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { mode = "new", server_id = null, snapshot = "456", size = "cx33" })
  }
  assert {
    condition     = length(data.hcloud_server.existing) == 0 && length(hcloud_server.fresh) == 1 && hcloud_server.fresh[0].keep_disk && hcloud_server.fresh[0].delete_protection && hcloud_server.fresh[0].rebuild_protection
    error_message = "Must protect one new host."
  }
}
