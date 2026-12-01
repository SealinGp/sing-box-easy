# sing-box 1.14 host-plan compatibility gap

> **Status:** decision pending
>
> **Observed:** 2026-09-30
>
> **Affected setup:** sing-box-easy compiled with sing-box Go options v1.12.12,
> running an installed sing-box core v1.14.1
>
> **Related design:** [sing-box version compatibility](sing-box-version-compatibility.md)

## Situation

A configuration accepted and used by the installed sing-box 1.14.1 core emits
the following warnings when sing-box-easy reads it:

```text
WARN config/document.go:133 could not parse a config section for the host plan; skipping it section=dns error=rules[4]: unknown DNS rule action: evaluate
WARN config/document.go:133 could not parse a config section for the host plan; skipping it section=route error=rules[5].source_mac_address: json: unknown field "source_mac_address"
```

The warnings may appear more than once because `GetRuntimeConfig` is used by
multiple controller operations, including host-network application and log
output discovery.

The active configuration is not invalid. Both constructs were introduced in
sing-box 1.14.0:

- DNS rule action `evaluate`;
- route rule matcher `source_mac_address`.

The installed 1.14.1 core understands them and continues running the
configuration.

## Confirmed cause

sing-box-easy currently pins this Go dependency:

```text
github.com/sagernet/sing-box v1.12.12
```

The active document is stored and validated as raw JSON, so semantic
validation correctly reaches the installed sing-box binary. Host-plan
derivation follows a different path: `Manager.GetRuntimeConfig` decodes the
complete `dns` and `route` sections into the v1.12.12 option structs.

The v1.12.12 DNS action decoder has no `evaluate` branch, and its default route
rule has no `source_mac_address` field. Decoding therefore fails even though
the installed 1.14.1 core accepts the same input.

`GetRuntimeConfig` handles this by logging the error and skipping the complete
section:

```text
raw configuration
       |
       +-- installed core validation (1.14.1) --------> accepted
       |
       +-- host-plan typed decoding (Go options 1.12.12)
                    |
                    +-- dns contains evaluate --------> entire dns skipped
                    |
                    +-- route contains source_mac_address
                                                       > entire route skipped
```

This is not caused by the app's custom registry. DNS rule-action decoding is
hard-coded by the pinned upstream option type. It is also not merely a stale
local executable: the repository and the inspected sing-box-easy executable
both report the v1.12.12 dependency.

## Reproduction evidence

A focused test called `GetRuntimeConfig` with `bin/1.json` twice. Both runs
deterministically emitted the two warnings above while returning no Go error.
That behavior matches the implementation: incompatible sections are skipped,
but the overall read is allowed to succeed.

The reproduction fixture contained these relevant shapes; unrelated values
and credentials were not inspected or recorded:

```json
{
  "dns": {
    "rules": [
      { "action": "evaluate" }
    ]
  },
  "route": {
    "rules": [
      {
        "action": "route",
        "source_mac_address": ["<MAC address>"]
      }
    ]
  }
}
```

## Operational impact

The sing-box process can continue running, but sing-box-easy receives an
incomplete model for OpenWrt host integration.

- The `inbounds` section can still be decoded, so the TUN firewall-zone plan
  may still be derived.
- The complete `route` section is absent from the host plan. The app cannot see
  the `hijack-dns` rule that connects a DNS inbound to dnsmasq, so it may decide
  that no DNS redirect is required.
- The complete `dns` section is absent from the host plan. The app cannot
  derive DNS-rebind exemptions from `hosts` servers.
- The panel may consequently look healthy while LAN clients bypass the
  intended sing-box DNS rules or private host answers are filtered by dnsmasq.

This is a real compatibility failure, not only noisy logging. Suppressing the
warnings without changing the parsing path would hide the degraded host plan.

## Options for a later decision

### Option A: derive the host plan from minimal raw JSON

Decode only the fields needed for OpenWrt integration instead of decoding the
complete sing-box sections:

- inbound `type`, `tag`, `listen`, `listen_port`, and `interface_name`;
- route-rule `action` and `inbound` for `hijack-dns` discovery;
- DNS-server fields required to identify private `hosts` answers.

Unknown matchers, actions, servers, and sibling fields would remain untouched
and would not prevent host-plan derivation.

**Advantages:** durable across future sing-box releases and consistent with
the existing “preserve before understanding” architecture.

**Costs:** requires a dedicated raw host-plan model and regression coverage so
that the minimal parser does not drift from the fields used by `DerivePlan`.

### Option B: upgrade the compiled sing-box dependency to 1.14.x

Upgrade the Go helper types so the currently observed fields decode.

**Advantages:** directly supports the known 1.14 fields and may simplify other
typed helpers.

**Costs:** not forward-compatible; the next new field can recreate the same
whole-section failure. An upgrade may also require adapting registries,
deprecated fields, and tests throughout the backend and schema generator.

### Option C: combine A and B

Use raw, minimal parsing for host integration and separately upgrade the typed
dependency for editor/schema support.

**Advantages:** fixes the architectural failure while keeping structured UI
helpers current.

**Costs:** largest immediate change and verification scope.

### Option D: accept the limitation temporarily

Continue running the valid 1.14 configuration and leave the warnings in place.

**Risk:** OpenWrt DNS integration may be absent or removed during service
start/restart even though sing-box itself starts successfully. This should only
be chosen if dnsmasq integration is intentionally managed outside
sing-box-easy.

## Suggested verification for any fix

1. Add a regression fixture containing both a DNS `evaluate` action and a
   route `source_mac_address` matcher.
2. Prove the current implementation loses the DNS and route host-plan inputs.
3. Verify the fixed implementation still derives:
   - the TUN firewall interface;
   - the dnsmasq upstream from a `hijack-dns` rule and DNS inbound;
   - private-host rebind exemptions.
4. Confirm unknown future fields in the same sections do not change the
   derived plan.
5. Run `go test ./...` and validate the fixture with an actual sing-box 1.14.1
   binary.

## References

- <https://sing-box.sagernet.org/configuration/dns/rule_action/>
- <https://sing-box.sagernet.org/configuration/route/rule/>
- <https://sing-box.sagernet.org/configuration/shared/neighbor/>

