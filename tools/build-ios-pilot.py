"""Build a local-only Shortcuts import experiment. No notification variables or network actions."""
import pathlib, plistlib, sys, uuid
# Never guess the installed apps. Select them on the device before enabling.
def uid():
    return str(uuid.uuid4()).upper()
trigger = dict(WFTriggerIdentifier='WFNotificationTrigger', WFTriggerUUID=uid(),
    WFTriggerSerializedParameters=dict(SelectedApps=[], Conditions=dict(
        Value=dict(WFActionParameterFilterPrefix=1, WFContentPredicateBoundedDate=False,
                   WFActionParameterFilterTemplates=[]), WFSerializationType='WFContentPredicateTableTemplate')))
action = dict(WFWorkflowActionIdentifier='is.workflow.actions.notification',
    WFWorkflowActionParameters=dict(UUID=uid(), WFNotificationActionTitle='薪动账本 · 本机测试',
        WFNotificationActionBody='本机测试已运行，未上传数据。', WFNotificationActionSound=False))
workflow = dict(WFWorkflowClientVersion='5114.0.8.3', WFWorkflowMinimumClientVersion=900,
    WFWorkflowMinimumClientVersionString='900', WFWorkflowIcon=dict(WFWorkflowIconStartColor=946986751,
    WFWorkflowIconGlyphNumber=61440), WFWorkflowActions=[action], WFWorkflowTriggers=[trigger],
    WFWorkflowInputContentItemClasses=[], WFWorkflowOutputContentItemClasses=[],
    WFWorkflowTypes=['WFWorkflowTypeShowInSearch'], WFWorkflowImportQuestions=[],
    WFWorkflowHasShortcutInputVariables=False, WFWorkflowHasOutputFallback=False, WFQuickActionSurfaces=[])
out = pathlib.Path(sys.argv[1])
out.write_bytes(plistlib.dumps(workflow, fmt=plistlib.FMT_BINARY))
assert plistlib.loads(out.read_bytes()) == workflow
