"""Create the public iOS 27 template without device-specific values. Sign separately."""
import pathlib, plistlib, sys, uuid

def uid():
    return str(uuid.uuid4()).upper()

actions = []
def action(name, **params):
    ref = uid()
    actions.append(dict(WFWorkflowActionIdentifier='is.workflow.actions.'+name,
                        WFWorkflowActionParameters=dict(UUID=ref, **params)))
    return dict(Type='ActionOutput', OutputUUID=ref)

def text(ref):
    return dict(WFSerializationType='WFTextTokenString',
                Value=dict(string='\ufffc', attachmentsByRange={'{0, 1}': ref}))

def variable(ref):
    return dict(WFSerializationType='WFTextTokenAttachment', Value=ref)

def guard(ref, condition, value):
    group = uid()
    action('conditional', GroupingIdentifier=group, WFControlFlowMode=0, WFCondition=condition, WFConditionalActionString=value,
           WFInput=dict(Type='Variable', Variable=variable(ref)))
    return group

def end(group):
    action('conditional', GroupingIdentifier=group, WFControlFlowMode=2)

def field(key, ref):
    return dict(WFItemType=0, WFKey=dict(WFSerializationType='WFTextTokenString',
                Value=dict(string=key, attachmentsByRange={})), WFValue=text(ref))

credential = action('gettext', WFTextActionText='PREVIEW')
enabled = guard(credential, 8, 'xd1_')
body = dict(Type='TriggerOutput', TriggerIdentifier='WFNotificationTrigger',
            Aggrandizements=[dict(Type='WFPropertyVariableAggrandizement', PropertyName='Body')])
# Leave bank syntax to the server. Skip explicit verification-code messages on device.
accepted = guard(body, 999, '验证码')
action('downloadurl', WFURL='https://ledger.crestkit.cn/api/ios/notice', WFHTTPMethod='POST', WFHTTPBodyType='JSON',
       WFJSONValues=dict(WFSerializationType='WFDictionaryFieldValue',
                         Value=dict(WFDictionaryFieldValueItems=[field('device',credential),field('notice',body)])))
end(accepted)
end(enabled)
trigger = dict(WFTriggerIdentifier='WFNotificationTrigger', WFTriggerUUID=uid(),
               WFTriggerSerializedParameters={})
question = dict(ActionIndex=0, Category='Parameter', ParameterKey='WFTextActionText',
                DefaultValue='PREVIEW', Text='粘贴已复制的薪动账本设备授权码。预览请保留 PREVIEW。绑定后会发送所选银行通知正文，请勿分享。')
workflow = dict(WFWorkflowClientVersion='5114.0.8.3', WFWorkflowMinimumClientVersion=900,
    WFWorkflowMinimumClientVersionString='900', WFWorkflowIcon=dict(WFWorkflowIconStartColor=946986751,
    WFWorkflowIconGlyphNumber=61440), WFWorkflowActions=actions, WFWorkflowTriggers=[trigger],
    WFWorkflowInputContentItemClasses=[], WFWorkflowOutputContentItemClasses=[],
    WFWorkflowTypes=['WFWorkflowTypeShowInSearch'], WFWorkflowImportQuestions=[question],
    WFWorkflowHasShortcutInputVariables=False, WFWorkflowHasOutputFallback=False, WFQuickActionSurfaces=[])
pathlib.Path(sys.argv[1]).write_bytes(plistlib.dumps(workflow,fmt=plistlib.FMT_BINARY))
