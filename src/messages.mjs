// OpenCode's RPC responses use the original Chinese strings. Translate only
// recognized messages. Folder names, paths and unknown system errors are data.
const english = {
  // Project catalog and primary folder
  '项目已在其他窗口更改，请刷新后重试。': 'The project changed in another window. Refresh and try again.',
  '远程工作区不能修改本地项目。': 'Remote workspaces cannot edit local projects.',
  '本地项目清单格式有误，已停止写入并保留原数据。':
    'The local project list is invalid. Your original data has been preserved.',
  '请连接本机的 OpenCode 服务。': 'Connect to the local OpenCode server.',
  '项目清单刚刚又有变化，请刷新后核对。':
    'The project list changed again. Refresh to review the latest version.',
  '项目已保存，部分目录暂未刷新，请重开项目或执行 /reload。':
    'Project saved. Some folders have not refreshed yet. Reopen the project or run /reload.',
  '请填写有效的项目名称。': 'Enter a valid project name.',
  '本地项目名称已存在。': 'A local project already uses this name.',
  '请先选择主文件夹。': 'Choose a primary folder first.',
  '主文件夹与当前项目位置不符，请选择实际路径后重试。':
    'The primary folder does not match the project location. Choose the actual folder and try again.',
  '已保存，请检查同名引用或执行 /reload 重新加载。':
    'Saved. Check for duplicate reference names or run /reload.',
  '已保存，但无法确认引用是否刷新，请重新打开项目。':
    'Saved. Reopen the project to check whether the references have refreshed.',
  '当前会话与目标主目录不属于同一项目，请重新选择。':
    'Choose a primary folder in the same project as the current session.',
  '新主目录尚未加载，请打开目标项目后再移动会话。':
    'The new primary folder has not loaded yet. Open the target project before moving this session.',
  '新主目录的引用尚未生效，未移动当前会话。':
    'The new primary folder’s references are not active yet. The session stayed in its original folder.',

  // Project configuration
  '项目配置已被其他窗口或程序修改，请重新加载后再保存。':
    'Another window or program changed the project configuration. Reload it before saving.',
  '无法确定项目目录。': 'Cannot determine the project folder.',
  '当前目录为 OpenCode 全局配置，禁止作为项目配置写入。':
    'This is the global OpenCode configuration folder. Choose a project folder instead.',
  '项目的 .opencode 是链接，不支持写入。':
    'Cannot write to the project’s .opencode folder because it is a link.',
  '请使用常规项目配置文件，不支持链接或特殊文件。':
    'Choose a regular project configuration file. Links and special files are unsupported.',
  '项目配置及 references 必须是 JSON 对象。':
    'The project configuration and references must both be JSON objects.',
  '项目配置中存在重复键，请修复后重试。':
    'Remove duplicate keys from the project configuration and try again.',
  '项目配置必须使用 UTF-8 编码。': 'Save the project configuration as UTF-8.',
  '无效的项目文件夹列表。': 'Invalid project folder list.',
  '引用别名格式不正确。': 'Invalid reference alias.',
  '无效的项目文件夹信息。': 'Invalid project folder details.',
  '共享引用不能包含配置变量。': 'Shared references cannot contain configuration variables.',
  '项目配置正在保存，请稍后重试。': 'The project configuration is being saved. Try again shortly.',
  '项目配置校验失败，未写入。': 'The project configuration failed validation. No changes were written.',
  '配置已写入，未能清理临时锁。请检查目录权限。':
    'Configuration saved. The temporary lock could not be removed. Check the folder permissions.',
  '项目配置已写入，但未能回读。请刷新后检查。':
    'Project configuration saved. Refresh to verify it because the file could not be read back.',

  // Sessions
  '无法读取当前会话，请刷新后检查。': 'Cannot read the current session. Refresh and check again.',
  '当前会话不存在或已归档。': 'The current session is missing or archived.',
  '请在主会话操作，不能单独移动子会话。':
    'Open the parent session. A child session cannot be moved on its own.',
  '只支持移动本机工作目录中的会话。': 'Only sessions in local working folders can be moved.',
  '会话已切换目录，请刷新后再操作。': 'The session has changed folders. Refresh before continuing.',
  '会话正在运行，请等它结束后再移动。': 'Wait for the session to finish before moving it.',
  '无法核对子会话，暂未移动。': 'Could not verify the child sessions. No sessions were moved.',
  '有子会话正在运行，请等它结束后再移动。':
    'Wait for all child sessions to finish before moving this session.',
  '子会话列表发生变化，请刷新后重试。': 'The list of child sessions has changed. Refresh and try again.',
  '请选择本机的完整目标目录。': 'Choose the full path to a local destination folder.',
  '原目录或目标目录已失效、不可读或不在本机。':
    'The source or destination folder is missing, unreadable or on another machine.',
  '目标目录与当前目录相同。': 'The session is already in the destination folder.',
  '请先打开已有的主会话。': 'Open an existing parent session first.',
  '本机项目位置已变化，请重新打开资源文件夹。':
    'The local project location has changed. Reopen the folder manager.',
  '正在移动当前会话，请勿重复操作。': 'This session is already being moved. Please wait.',
  '未确认当前会话已移至目标目录，请先刷新核对，避免重复移动。':
    'Could not confirm the move. Refresh and check the session folder before trying again.',
  '主会话已移动，部分子会话未确认跟随，请检查。':
    'The parent session moved. Check the child sessions because some moves could not be confirmed.',
  '已确认主会话位置变更，但移动过程中出现异常，请核对关联会话。':
    'The parent session moved, but an error occurred during the move. Check the linked sessions.',

  // Folder validation, storage and refresh
  '无法处理资源文件夹，请检查目录和访问权限。':
    'Cannot manage these folders. Check their paths and permissions.',
  '未收到文件夹列表。': 'No folder list was supplied.',
  '请使用文件夹的完整路径，并检查别名和用途。':
    'Use an absolute folder path and check the alias and description.',
  '请选择有效的 Windows 文件夹。': 'Choose a valid Windows folder.',
  '资源文件夹列表已经变化，请刷新后再保存。': 'The folder list has changed. Refresh before saving.',
  '项目位置已变化，请重新打开管理窗口。': 'The project location has changed. Reopen the folder manager.',
  '已保存，但当前引用与配置还不一致。请刷新检查同名引用，或在输入框执行 /reload。':
    'Saved. Active references still differ from the configuration. Refresh and check for duplicate aliases or run /reload.',
  路径不是文件夹: 'The path is not a folder',
  文件夹不存在: 'Folder not found',
  没有读取权限: 'Read access denied',
  无法访问文件夹: 'Cannot access this folder',
  检查文件夹超时: 'Folder check timed out',
  网络路径未自动检测: 'Network path not checked automatically',
  请填写别名: 'Enter an alias',
  '别名不能包含空格、@、斜线、逗号、反引号或配置变量':
    'Aliases cannot contain whitespace, @, slashes, commas, backticks or configuration variables',
  '别名已被使用，请修改': 'This alias is already in use. Choose another one.',
  该文件夹已添加或是当前项目: 'This folder is already listed or is the current project folder.',
}

function folderIssue(issue, alias = '') {
  const label = alias || 'the primary folder'
  switch (issue) {
    case '路径不是文件夹':
      return alias ? alias + ' does not point to a folder.' : 'The primary path is not a folder.'
    case '文件夹不存在':
      return alias ? 'No folder was found for ' + alias + '.' : 'The primary folder does not exist.'
    case '没有读取权限':
      return 'Read access denied for ' + label + '.'
    case '无法访问文件夹':
      return 'Cannot access ' + label + '.'
    case '检查文件夹超时':
      return 'Timed out while checking ' + label + '.'
    default:
      return ''
  }
}

const readback = '已保存，重新读取失败。请执行 /reload 后重新检查。'

export function translate(s) {
  if (typeof s !== 'string' || !/[\u4e00-\u9fff]/.test(s)) return s
  if (english[s]) return english[s]
  if (s.startsWith(readback)) {
    const detail = s.slice(readback.length)
    return (
      'Saved. Could not read back the changes. Run /reload and check again.' +
      (detail ? ' ' + translate(detail) : '')
    )
  }
  let match = /^项目配置第 (\d+) 行附近的 JSON 格式有误，请修复后重试。$/.exec(s)
  if (match)
    return 'Fix the invalid JSON near line ' + match[1] + ' of the project configuration and try again.'
  match = /^此主目录已归属「(.+)」，请直接编辑该项目。$/.exec(s)
  if (match) return 'This primary folder already belongs to “' + match[1] + '”. Edit that project instead.'
  match = /^别名 @(.+) 已被占用(，请换一个别名)?。$/.exec(s)
  if (match)
    return 'The alias @' + match[1] + ' is already in use.' + (match[2] ? ' Choose another alias.' : '')
  match = /^已添加该文件夹，或它就是当前项目目录。请检查 @(.+)。$/.exec(s)
  if (match) return 'Check @' + match[1] + '. This folder is already listed or is the current project folder.'
  match = /^主文件夹(.+)，请重新选择。$/.exec(s)
  if (match) {
    const message = folderIssue(match[1])
    if (message) return message + ' Choose another primary folder.'
  }
  match = /^@([^\s]+) (.+)，请重新选择。$/.exec(s)
  if (match) {
    const message = folderIssue(match[2], '@' + match[1])
    if (message) return message + ' Choose another folder.'
  }
  return s
}
