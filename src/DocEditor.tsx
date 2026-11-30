import {
  MDXEditor,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  tablePlugin,
  linkPlugin,
  linkDialogPlugin,
  diffSourcePlugin,
  toolbarPlugin,
  UndoRedo,
  BoldItalicUnderlineToggles,
  BlockTypeSelect,
  ListsToggle,
  InsertTable,
  CreateLink,
  Separator,
  DiffSourceToggleWrapper,
} from '@mdxeditor/editor'
import '@mdxeditor/editor/style.css'

interface Props {
  // 문서가 바뀔 때 에디터를 새로 만들기 위해 부모가 key로 docId를 넘긴다.
  initialMarkdown: string
  // isInitialNormalize: 에디터가 처음 불러오면서 서식만 정리한 경우 true
  onChange: (markdown: string, isInitialNormalize: boolean) => void
}

export default function DocEditor({ initialMarkdown, onChange }: Props) {
  return (
    <MDXEditor
      className="doc-editor"
      contentEditableClassName="doc-content"
      markdown={initialMarkdown}
      onChange={onChange}
      plugins={[
        headingsPlugin(),
        listsPlugin(),
        quotePlugin(),
        thematicBreakPlugin(),
        tablePlugin(),
        linkPlugin(),
        linkDialogPlugin(),
        markdownShortcutPlugin(),
        diffSourcePlugin({ diffMarkdown: initialMarkdown, viewMode: 'rich-text' }),
        toolbarPlugin({
          toolbarContents: () => (
            <DiffSourceToggleWrapper>
              <UndoRedo />
              <Separator />
              <BlockTypeSelect />
              <BoldItalicUnderlineToggles />
              <Separator />
              <ListsToggle />
              <CreateLink />
              <InsertTable />
            </DiffSourceToggleWrapper>
          ),
        }),
      ]}
    />
  )
}
