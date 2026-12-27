"""Build a public iPhone Shortcut. Sign with Apple's shortcuts CLI before distributing."""
import json
from pathlib import Path
import plistlib
import sys
import uuid

URL = "https://forma-health-sync.roamingbluff64.chatgpt.site/ingest"
types = json.loads((Path(__file__).resolve().parents[1] / "health-types.json").read_text())
actions = []


def uid(suffix=""):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, URL + str(len(actions)) + suffix)).upper()


def state(kind, value):
    return {"WFSerializationType": kind, "Value": value}


def ref(**data):
    return state("WFTextTokenAttachment", data)


def action(identifier, output="", **params):
    key = uid()
    actions.append({"WFWorkflowActionIdentifier": "is.workflow.actions." + identifier,
                    "WFWorkflowActionParameters": dict(params, UUID=key)})
    return ref(Type="ActionOutput", OutputName=output, OutputUUID=key)


def text(*parts):
    attachments = {}
    string = ""
    for part in parts:
        if isinstance(part, str):
            string += part
        else:
            attachments["{%d, 1}" % len(string)] = part["Value"]
            string += "\ufffc"
    return state("WFTextTokenString", {"string": string, "attachmentsByRange": attachments})


def dictionary(fields):
    items = [{"WFItemType": 0, "WFKey": text(k), "WFValue": v} for k, v in fields.items()]
    return state("WFDictionaryFieldValue", {"WFDictionaryFieldValueItems": items})


def adjust(date, operation, count=None, unit="days"):
    duration = {}
    if count is not None:
        duration["WFDuration"] = state("WFQuantityFieldValue", {"Magnitude": count, "Unit": unit})
    return action("adjustdate", "Adjusted Date", WFDate=date, WFAdjustOperation=operation, **duration)


def formatted(date, pattern):
    return action("format.date", "Formatted Date", WFDate=date, WFDateFormatStyle="Custom",
                  WFDateFormat="Custom", WFDateFormatString=pattern, WFTimeFormatStyle="None")


def find(label, start, end):
    rows = [
        dict(Bounded=True, Removable=False, Operator=4, Property="Type",
             Values={"Enumeration": state("WFStringSubstitutableState", label)}),
        dict(Bounded=True, Removable=True, Operator=1003,
             Property="End Date" if label == "Sleep" else "Start Date",
             Values={"Date": start, "AnotherDate": end}),
    ]
    predicate = state("WFContentPredicateTableTemplate", {
        "WFActionParameterFilterPrefix": 1, "WFContentPredicateBoundedDate": False,
        "WFActionParameterFilterTemplates": rows})
    opts = {}
    if any(spec[1] == label and spec[2] == "Latest" for spec in types.values()):
        opts.update(WFContentItemSortProperty="Start Date", WFContentItemSortOrder="Latest First",
                    WFContentItemLimitEnabled=True, WFContentItemLimitNumber=1)
    return action("filter.health.quantity", "Health Samples", WFContentItemFilter=predicate, **opts)


def detail(samples, prop):
    return action("properties.health.quantity", prop, WFContentItemPropertyName=prop, WFInput=samples)


def flow(kind, group, mode, output="", **params):
    return action(kind, output, GroupingIdentifier=group, WFControlFlowMode=mode, **params)


def when_present(samples, compute):
    group = uid("if")
    flow("conditional", group, 0, WFCondition=100, WFInput={"Type": "Variable", "Variable": samples})
    compute()
    flow("conditional", group, 1)
    action("gettext", "Text", WFTextActionText="missing")
    return flow("conditional", group, 2, "If Result")


def aggregate(samples, operation):
    values = detail(samples, "Value")
    return action("statistics", "Statistics", Input=values, WFStatisticsOperation=operation)


def sleep_rows(samples):
    # Combine intervals on the server so overlapping stages are never added twice.
    group = uid("sleep")
    flow("repeat.each", group, 0, WFInput=samples)
    item = ref(Type="Variable", VariableName="Repeat Item")
    stage = detail(item, "Value")
    pattern = "yyyy-MM-dd'T'HH:mm:ssXXXXX"
    start = formatted(detail(item, "Start Date"), pattern)
    end = formatted(detail(item, "End Date"), pattern)
    action("gettext", "Text", WFTextActionText=text(start, "|", end, "|", stage))
    results = flow("repeat.each", group, 2, "Repeat Results")
    action("text.combine", "Combined Text", text=results, WFTextSeparator="New Lines")


key = action("gettext", "Text", WFTextActionText="")
action("comment", WFCommentActionText=(
    "Keep the private upload key above secret. Never share your installed copy. "
    "This sends three local dates of selected Health totals and sleep intervals to Forma Sync. "
    "Choose the metrics you allow in Health. Run once unlocked before scheduling."))
# Fetch only the owner's sharing choices. On failure, no topic matches.
selection = action("downloadurl", "Contents of URL", WFURL=URL, WFHTTPMethod="POST",
                   WFHTTPBodyType="JSON", WFJSONValues=dictionary({"format": text("forma-choices-v2")}),
                   WFHTTPHeaders=dictionary({"Authorization": text("Bearer ", key)}))
choices = action("gettext", "Text", WFTextActionText=text(selection))
today = adjust(ref(Type="CurrentDate"), "Get Start of Day")
body = {"format": text("forma-shortcut-v2"), "timezone": text(formatted(today, "VV"))}
dates = []
for offset in (2, 1, 0):
    start = adjust(today, "Subtract", offset) if offset else today
    end = adjust(adjust(start, "Add", 1), "Subtract", 1, "sec")
    body["d%d_date" % offset] = text(formatted(start, "yyyy-MM-dd"))
    dates.append((start, end))


def quantity(samples, operation):
    value = (detail(samples, "Value") if operation == "Latest"
             else aggregate(samples, operation))
    first = action("getitemfromlist", "Item from List", WFInput=samples,
                   WFItemSpecifier="First Item")
    unit = detail(first, "Unit")
    action("gettext", "Text", WFTextActionText=text(value, "~", unit))


for name, (_, label, operation, _) in types.items():
    group = uid("choice")
    flow("conditional", group, 0, WFCondition=99, WFConditionalActionString="|" + name + "|",
         WFInput={"Type": "Variable", "Variable": choices})
    values = []
    for start, end in dates:
        if label == "Sleep":
            samples = find(label, adjust(start, "Subtract", 12, "hr"), adjust(start, "Add", 12, "hr"))
            values.append(when_present(samples, lambda: sleep_rows(samples)))
        else:
            samples = find(label, start, end)
            values.append(when_present(samples, lambda: quantity(samples, operation)))
    action("gettext", "Text", WFTextActionText=text(values[0], ";;", values[1], ";;", values[2]))
    flow("conditional", group, 1)
    action("gettext", "Text", WFTextActionText="off")
    body[name] = text(flow("conditional", group, 2, "If Result"))

result = action("downloadurl", "Contents of URL", WFURL=URL, WFHTTPMethod="POST",
                WFHTTPBodyType="JSON", WFJSONValues=dictionary(body),
                WFHTTPHeaders=dictionary({"Authorization": text("Bearer ", key)}))
action("notification", WFNotificationActionTitle="Forma Sync", WFNotificationActionBody=text(result))
workflow = {
    "WFWorkflowClientVersion": "4000.0.4", "WFWorkflowMinimumClientVersion": 900,
    "WFWorkflowName": "Sync Forma", "WFWorkflowIcon": {
        "WFWorkflowIconStartColor": 4292093695, "WFWorkflowIconGlyphNumber": 59511},
    "WFWorkflowTypes": [], "WFWorkflowInputContentItemClasses": [],
    "WFWorkflowImportQuestions": [{
        "ActionIndex": 0, "Category": "Parameter", "ParameterKey": "WFTextActionText",
        "Text": "Paste your private Forma upload key (without Bearer). Get it in Forma Sync → Apple Health setup.",
        "DefaultValue": ""}],
    "WFWorkflowActions": actions,
}
data = plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY)
assert plistlib.loads(data) == workflow
assert len({a["WFWorkflowActionParameters"]["UUID"] for a in actions}) == len(actions)
assert len(body) == 5 + len(types)
with open(sys.argv[1], "wb") as output:
    output.write(data)
