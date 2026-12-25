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
    defaults = { name = "fixture", primary_disk_size = 40, ipv6_address = "", labels = { environment = "staging", project = "123", service = "hodeconnect" }, ipv4_address = "192.0.2.99", firewall_ids = [], location = "hel1", delete_protection = true, rebuild_protection = true, server_type = "cx23" }
  }
}
variables {
  installation = { environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }
}
run "retain" {
  command = plan
  assert {
    condition = (length(hcloud_server.fresh) == 0 && length(hcloud_firewall_attachment.existing) == 1 && length(output.private_inventory.nodes) == 4 &&
      length(hcloud_firewall.vpn.rule) == 9 &&
      alltrue([for r in hcloud_firewall.vpn.rule : r.protocol == "udp" ?
        lookup({ "51820" = "192.0.2.1/32", "51821" = "192.0.2.2/32", "51822" = "192.0.2.5/32", "51823" = "192.0.2.4/32" }, r.port, "") == one(r.direction == "in" ? r.source_ips : r.destination_ips) :
        r.direction == "out" && r.protocol == "tcp" && r.port == "443" && one(r.destination_ips) == "192.0.2.3/32"
    ]))
    error_message = "Must keep the retained host."
  }
}
run "fresh" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { mode = "new", server_id = null, snapshot = "456", size = "cx33" })
  }
  assert {
    condition     = length(data.hcloud_server.existing) == 0 && length(hcloud_server.fresh) == 1 && hcloud_server.fresh[0].keep_disk && hcloud_server.fresh[0].delete_protection && hcloud_server.fresh[0].rebuild_protection && one(hcloud_server.fresh[0].public_net).ipv4_enabled && !one(hcloud_server.fresh[0].public_net).ipv6_enabled
    error_message = "Must protect one new host."
  }
}

run "over_budget" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { ceiling_cents = 600 })
  }
  expect_failures = [var.installation]
}

run "conflicting_network" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { network = "10.238.0.0/16" })
  }
  expect_failures = [var.installation]
}

run "broad_peer" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { staff = "0.0.0.0/0" })
  }
  expect_failures = [var.installation]
}

run "wrong_host" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { name = "other" })
  }
  expect_failures = [data.hcloud_server.existing]
}

run "expired" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { approval_until = "2020-01-01T00:00:00Z" })
  }
  expect_failures = [hcloud_network.private]
}

run "unrelated_firewall" {
  command = plan
  override_data {
    target = data.hcloud_server.existing
    values = { name = "fixture", primary_disk_size = 40, ipv6_address = "", labels = { environment = "staging", project = "123", service = "hodeconnect" }, ipv4_address = "192.0.2.99", firewall_ids = [121, 122], location = "hel1", delete_protection = true, rebuild_protection = true, server_type = "cx23" }
  }
  expect_failures = [hcloud_firewall_attachment.existing, hcloud_server_network.node]
}

run "management_without_product" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { environment = "production", product = null, mode = "new", server_id = null, snapshot = "456" })
  }
  assert {
    condition = length(hcloud_firewall.vpn.rule) == 7 && alltrue([for r in hcloud_firewall.vpn.rule :
      (r.direction == "in" && r.protocol == "udp" && r.port == "51820" && r.source_ips == toset(["192.0.2.1/32"])) ||
      (r.direction == "out" && r.protocol == "udp" && r.port == "51820" && r.destination_ips == toset(["192.0.2.1/32"])) ||
      (r.protocol == "udp" && r.port == "51822" && one(r.direction == "in" ? r.source_ips : r.destination_ips) == "192.0.2.5/32") ||
      (r.protocol == "udp" && r.port == "51823" && one(r.direction == "in" ? r.source_ips : r.destination_ips) == "192.0.2.4/32") ||
      (r.direction == "out" && r.protocol == "tcp" && r.port == "443" && r.destination_ips == toset(["192.0.2.3/32"]))
    ])
    error_message = "The management plan cannot open the product VPN."
  }
}

run "missing_staff" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { staff = null })
  }
  expect_failures = [var.installation]
}

run "staging_requires_product" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { product = null })
  }
  expect_failures = [var.installation]
}

run "missing_link" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { link = null })
  }
  expect_failures = [var.installation]
}

run "wide_admin" {
  command = plan
  variables {
    installation = merge({ environment = "staging", project = "123", location = "hel1", network = "10.25.0.0/16", owner = "sample", monthly_cents = 650, ceiling_cents = 900, approval_until = "2035-01-01T00:00:00Z", size = "cx23", mode = "adopt", server_id = 123, name = "fixture", staff = "192.0.2.1/32", admin = "192.0.2.4/32", link = "192.0.2.5/32", product = "192.0.2.2/32", egress = "192.0.2.3/32" }, { admin = "192.0.2.0/24" })
  }
  expect_failures = [var.installation]
}
