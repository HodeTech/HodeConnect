mock_provider "hcloud" {
  mock_resource "hcloud_network" {
    defaults = { id = "123" }
  }
}
variables {
  installation = {
    environment    = "staging"
    project        = "12345"
    location       = "hel1"
    snapshot       = "5678"
    network        = "10.27.0.0/16"
    monthly_cents  = 15000
    ceiling_cents  = 18000
    owner          = "sample"
    approval_until = "2035-01-01T00:00:00Z"
    sizes          = { gateway = "cx23", panel = "cx23", application = "cx33", database = "cx33" }
  }
}
run "private_only" {
  command = plan
  assert {
    condition     = length(hcloud_server.node) == 4 && alltrue([for node in hcloud_server.node : node.delete_protection && node.rebuild_protection && !one(node.public_net).ipv4_enabled && !one(node.public_net).ipv6_enabled])
    error_message = "Expected four protected private nodes."
  }
}
run "expired" {
  command = plan
  variables {
    installation = {
      environment    = "staging"
      project        = "12345"
      location       = "hel1"
      snapshot       = "5678"
      network        = "10.27.0.0/16"
      monthly_cents  = 15000
      ceiling_cents  = 18000
      owner          = "sample"
      approval_until = "2020-01-01T00:00:00Z"
      sizes          = { gateway = "cx23", panel = "cx23", application = "cx33", database = "cx33" }
    }
  }
  expect_failures = [hcloud_network.private]
}
