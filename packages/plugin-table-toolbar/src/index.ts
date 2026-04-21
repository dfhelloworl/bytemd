import type { BytemdPlugin, BytemdEditorContext } from 'bytemd'
import type { Editor, Position } from 'codemirror'
import type CodeMirror from 'codemirror'

export interface TableInfo {
  startLine: number
  endLine: number
  separatorLine: number
  currentRow: number
  currentCol: number
  rows: string[]
  colCount: number
}

export interface BytemdPluginTableToolbarOptions {
  position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'
}

function isTableRow(line: string): boolean {
  return /^\s*\|.*\|\s*$/.test(line.trim())
}

function isSeparatorRow(line: string): boolean {
  return /^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(line.trim())
}

function parseCell(line: string): string[] {
  const trimmed = line.trim()
  const withoutOuterPipes = trimmed.slice(1, -1)
  return withoutOuterPipes.split('|').map((cell) => cell.trim())
}

function getTableInfo(editor: Editor): TableInfo | null {
  const cursor = editor.getCursor()
  const currentLine = cursor.line
  const lineText = editor.getLine(currentLine)

  if (!isTableRow(lineText)) {
    return null
  }

  let startLine = currentLine
  while (startLine > 0) {
    const prevLine = editor.getLine(startLine - 1)
    if (isTableRow(prevLine)) {
      startLine--
    } else {
      break
    }
  }

  let endLine = currentLine
  while (endLine < editor.lineCount() - 1) {
    const nextLine = editor.getLine(endLine + 1)
    if (isTableRow(nextLine)) {
      endLine++
    } else {
      break
    }
  }

  let separatorLine = -1
  for (let i = startLine; i <= endLine; i++) {
    const line = editor.getLine(i)
    if (isSeparatorRow(line)) {
      separatorLine = i
      break
    }
  }

  if (separatorLine === -1) {
    return null
  }

  const rows: string[] = []
  for (let i = startLine; i <= endLine; i++) {
    rows.push(editor.getLine(i))
  }

  const firstRowCells = parseCell(rows[0])
  const colCount = firstRowCells.length

  const currentRow = currentLine - startLine

  const currentRowCells = parseCell(lineText)
  let currentCol = 0
  let charCount = 0
  const lineWithoutOuter = lineText.trim().slice(1, -1)

  for (let i = 0; i < currentRowCells.length; i++) {
    const cell = currentRowCells[i]
    const cellStart = charCount
    const cellEnd = charCount + cell.length

    if (cursor.ch >= cellStart + 1 && cursor.ch <= cellEnd + 1) {
      currentCol = i
      break
    }

    charCount = cellEnd + 1
  }

  return {
    startLine,
    endLine,
    separatorLine,
    currentRow,
    currentCol,
    rows,
    colCount,
  }
}

function createEmptyRow(colCount: number): string {
  return '| ' + Array(colCount).fill(' ').join(' | ') + ' |'
}

function createSeparatorCell(alignment: 'left' | 'center' | 'right' | 'default'): string {
  switch (alignment) {
    case 'left':
      return ':---'
    case 'center':
      return ':---:'
    case 'right':
      return '---:'
    default:
      return '---'
  }
}

function performTableOperation(
  ctx: BytemdEditorContext,
  operation: string
): void {
  const { editor, codemirror } = ctx
  const tableInfo = getTableInfo(editor)

  if (!tableInfo) return

  const { startLine, endLine, separatorLine, currentRow, currentCol, rows, colCount } =
    tableInfo

  const originalCursor = editor.getCursor()
  const originalLineContent = editor.getLine(originalCursor.line)
  const originalCh = originalCursor.ch

  let newRows = [...rows]
  let newRowOffset = 0
  let newColOffset = 0
  let shouldDelete = false

  switch (operation) {
    case 'insertRowAbove': {
      const newRow = createEmptyRow(colCount)
      const insertPos = currentRow
      newRows.splice(insertPos, 0, newRow)
      newRowOffset = 1
      break
    }

    case 'insertRowBelow': {
      const newRow = createEmptyRow(colCount)
      const insertPos = currentRow + 1
      if (insertPos > separatorLine - startLine) {
        newRows.splice(insertPos, 0, newRow)
      } else {
        newRows.splice(separatorLine - startLine + 1, 0, newRow)
      }
      newRowOffset = 1
      break
    }

    case 'insertColLeft': {
      newRows = newRows.map((row, index) => {
        const cells = parseCell(row)
        if (index === separatorLine - startLine) {
          const newSeparatorCell = '---'
          cells.splice(currentCol, 0, newSeparatorCell)
        } else {
          cells.splice(currentCol, 0, ' ')
        }
        return '| ' + cells.join(' | ') + ' |'
      })
      newColOffset = 1
      break
    }

    case 'insertColRight': {
      newRows = newRows.map((row, index) => {
        const cells = parseCell(row)
        if (index === separatorLine - startLine) {
          const newSeparatorCell = '---'
          cells.splice(currentCol + 1, 0, newSeparatorCell)
        } else {
          cells.splice(currentCol + 1, 0, ' ')
        }
        return '| ' + cells.join(' | ') + ' |'
      })
      break
    }

    case 'deleteRow': {
      if (rows.length <= 2) return
      if (currentRow === separatorLine - startLine) return
      newRows.splice(currentRow, 1)
      shouldDelete = true
      if (currentRow >= newRows.length) {
        newRowOffset = -1
      }
      break
    }

    case 'deleteCol': {
      if (colCount <= 1) return
      newRows = newRows.map((row) => {
        const cells = parseCell(row)
        cells.splice(currentCol, 1)
        return '| ' + cells.join(' | ') + ' |'
      })
      shouldDelete = true
      if (currentCol >= colCount - 1) {
        newColOffset = -1
      }
      break
    }

    case 'alignLeft':
    case 'alignCenter':
    case 'alignRight':
    case 'alignDefault': {
      const alignType: 'left' | 'center' | 'right' | 'default' =
        operation === 'alignLeft'
          ? 'left'
          : operation === 'alignCenter'
            ? 'center'
            : operation === 'alignRight'
              ? 'right'
              : 'default'

      const separatorRowIndex = separatorLine - startLine
      const separatorCells = parseCell(newRows[separatorRowIndex])
      separatorCells[currentCol] = createSeparatorCell(alignType)
      newRows[separatorRowIndex] = '| ' + separatorCells.join(' | ') + ' |'
      break
    }

    case 'deleteTable': {
      editor.replaceRange(
        '',
        codemirror.Pos(startLine, 0),
        codemirror.Pos(endLine + 1, 0)
      )
      editor.setCursor(codemirror.Pos(startLine, 0))
      return
    }
  }

  const newContent = newRows.join('\n') + '\n'
  editor.replaceRange(
    newContent,
    codemirror.Pos(startLine, 0),
    codemirror.Pos(endLine + 1, 0)
  )

  let finalRow = originalCursor.line + newRowOffset
  let finalCol = currentCol + newColOffset

  if (shouldDelete) {
    if (operation === 'deleteRow') {
      if (currentRow >= newRows.length) {
        finalRow = startLine + newRows.length - 1
      } else {
        finalRow = startLine + currentRow
      }
    } else if (operation === 'deleteCol') {
      if (currentCol >= colCount - 1) {
        finalCol = colCount - 2
      } else {
        finalCol = currentCol
      }
      finalRow = startLine + currentRow
    }
  } else {
    if (operation === 'insertRowAbove') {
      finalRow = startLine + currentRow
    } else if (operation === 'insertRowBelow') {
      finalRow = startLine + currentRow + 1
    } else if (operation === 'insertColLeft') {
      finalRow = startLine + currentRow
      finalCol = currentCol + 1
    } else {
      finalRow = startLine + currentRow
      finalCol = currentCol
    }
  }

  finalRow = Math.max(startLine, Math.min(finalRow, startLine + newRows.length - 1))

  const newLineContent = editor.getLine(finalRow)
  const cells = parseCell(newLineContent)
  finalCol = Math.max(0, Math.min(finalCol, cells.length - 1))

  let targetCh = 2
  for (let i = 0; i < finalCol; i++) {
    targetCh += cells[i].length + 3
  }

  editor.setCursor(codemirror.Pos(finalRow, targetCh))
}

function getEditorElement(root: HTMLElement): HTMLElement | null {
  return root.querySelector('.bytemd-editor')
}

function createToolbar(ctx: BytemdEditorContext): HTMLElement {
  const { root } = ctx

  const existingToolbar = root.querySelector('.bytemd-table-toolbar')
  if (existingToolbar) {
    return existingToolbar as HTMLElement
  }

  const toolbar = document.createElement('div')
  toolbar.className = 'bytemd-table-toolbar'
  toolbar.style.cssText = `
    position: absolute;
    top: 10px;
    right: 10px;
    background: #fff;
    border: 1px solid #e1e4e8;
    border-radius: 6px;
    padding: 8px;
    box-shadow: 0 3px 6px rgba(0,0,0,0.1);
    z-index: 1000;
    display: none;
    flex-wrap: wrap;
    gap: 4px;
    max-width: 280px;
  `

  const buttons = [
    { id: 'insertRowAbove', label: '上插行', title: '在当前行上方插入一行' },
    { id: 'insertRowBelow', label: '下插行', title: '在当前行下方插入一行' },
    { id: 'insertColLeft', label: '左插列', title: '在当前列左侧插入一列' },
    { id: 'insertColRight', label: '右插列', title: '在当前列右侧插入一列' },
    { id: 'deleteRow', label: '删行', title: '删除当前行' },
    { id: 'deleteCol', label: '删列', title: '删除当前列' },
    { id: 'alignLeft', label: '左对齐', title: '当前列左对齐' },
    { id: 'alignCenter', label: '居中', title: '当前列居中对齐' },
    { id: 'alignRight', label: '右对齐', title: '当前列右对齐' },
    { id: 'alignDefault', label: '默认', title: '当前列默认对齐' },
    { id: 'deleteTable', label: '删表', title: '删除整个表格' },
  ]

  buttons.forEach((btn) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.action = btn.id
    button.title = btn.title
    button.textContent = btn.label
    button.style.cssText = `
      padding: 4px 8px;
      font-size: 12px;
      border: 1px solid #e1e4e8;
      border-radius: 4px;
      background: #fafbfc;
      cursor: pointer;
      white-space: nowrap;
      user-select: none;
    `

    button.addEventListener('mouseenter', () => {
      button.style.background = '#f3f4f6'
    })
    button.addEventListener('mouseleave', () => {
      button.style.background = '#fafbfc'
    })

    button.addEventListener('mousedown', (e) => {
      e.preventDefault()
    })

    button.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      performTableOperation(ctx, btn.id)
      ctx.editor.focus()
    })

    toolbar.appendChild(button)
  })

  const editorEl = getEditorElement(root)
  if (editorEl) {
    editorEl.style.position = 'relative'
    editorEl.appendChild(toolbar)
  } else {
    root.style.position = 'relative'
    root.appendChild(toolbar)
  }

  return toolbar
}

export default function tableToolbar({
  position = 'top-right',
}: BytemdPluginTableToolbarOptions = {}): BytemdPlugin {
  return {
    editorEffect(ctx) {
      const { editor, root } = ctx

      let toolbar: HTMLElement | null = null
      let isToolbarVisible = false
      let lastTableInfo: TableInfo | null = null

      const checkCursor = () => {
        const tableInfo = getTableInfo(editor)

        if (tableInfo) {
          lastTableInfo = tableInfo
          if (!toolbar) {
            toolbar = createToolbar(ctx)
          }
          toolbar.style.display = 'flex'
          isToolbarVisible = true
        } else {
          if (toolbar && isToolbarVisible) {
            toolbar.style.display = 'none'
            isToolbarVisible = false
          }
        }
      }

      editor.on('cursorActivity', checkCursor)
      editor.on('change', checkCursor)

      checkCursor()

      return () => {
        editor.off('cursorActivity', checkCursor)
        editor.off('change', checkCursor)

        if (toolbar && toolbar.parentNode) {
          toolbar.parentNode.removeChild(toolbar)
        }
      }
    },
  }
}
