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

target=action('url', WFURLActionURL='')
def literal(value):
    return dict(WFSerializationType='WFTextTokenString',Value=dict(string=value,attachmentsByRange={}))
action('downloadurl', WFURL=text(target), WFHTTPMethod='POST', WFHTTPBodyType='JSON',
       WFJSONValues=dict(WFSerializationType='WFDictionaryFieldValue',
       Value=dict(WFDictionaryFieldValueItems=[dict(WFItemType=0,WFKey=literal('ping'),WFValue=literal('ok'))])))
trigger = dict(WFTriggerIdentifier='WFNotificationTrigger', WFTriggerUUID=uid(),
               WFTriggerSerializedParameters={})
question=dict(ActionIndex=0,Category='Parameter',ParameterKey='WFURLActionURL',DefaultValue='',
              Text='请粘贴薪动账本刚刚复制的测试设备码（完整地址）。只发送连接信号，不发送通知内容。')
workflow = dict(WFWorkflowClientVersion='5114.0.8.3', WFWorkflowMinimumClientVersion=900,
    WFWorkflowMinimumClientVersionString='900', WFWorkflowIcon=dict(WFWorkflowIconStartColor=946986751,
    WFWorkflowIconGlyphNumber=61440), WFWorkflowActions=actions, WFWorkflowTriggers=[trigger],
    WFWorkflowInputContentItemClasses=[], WFWorkflowOutputContentItemClasses=[],
    WFWorkflowTypes=['WFWorkflowTypeShowInSearch'], WFWorkflowImportQuestions=[question],
    WFWorkflowHasShortcutInputVariables=False, WFWorkflowHasOutputFallback=False, WFQuickActionSurfaces=[])
pathlib.Path(sys.argv[1]).write_bytes(plistlib.dumps(workflow,fmt=plistlib.FMT_BINARY))
