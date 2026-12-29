import React, { useMemo, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import {
  parseInlineMarkdown,
  parseMarkdownBlocks,
  tokenizeCodeLine,
} from '../lib/markdownParser';
import { hapticSuccess } from '../lib/haptics';
import { useTheme } from '../theme/ThemeProvider';
import { useToast } from '../context/ToastContext';
import { radius, spacing } from '../theme/colors';

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

function InlineText({
  text,
  baseStyle,
}: {
  text: string;
  baseStyle?: object;
}) {
  const { colors, fontScale } = useTheme();
  const segments = useMemo(() => parseInlineMarkdown(text), [text]);

  return (
    <Text
      selectable
      style={[
        styles.bodyText,
        {
          color: colors.text,
          fontSize: 15.5 * fontScale,
          lineHeight: 24 * fontScale,
        },
        baseStyle,
      ]}
    >
      {segments.map((seg, idx) => {
        if (seg.type === 'bold') {
          return (
            <Text key={idx} style={styles.bold}>
              {seg.text}
            </Text>
          );
        }
        if (seg.type === 'italic') {
          return (
            <Text key={idx} style={styles.italic}>
              {seg.text}
            </Text>
          );
        }
        if (seg.type === 'code') {
          return (
            <Text
              key={idx}
              style={[
                styles.inlineCode,
                {
                  backgroundColor: colors.surfaceVariant,
                  color: colors.text,
                  fontFamily: MONO_FONT,
                },
              ]}
            >
              {` ${seg.text} `}
            </Text>
          );
        }
        if (seg.type === 'link') {
          return (
            <Text
              key={idx}
              style={[styles.link, { color: colors.accent }]}
              onPress={() => {
                void Linking.openURL(seg.url).catch(() => {});
              }}
            >
              {seg.text}
            </Text>
          );
        }
        return <Text key={idx}>{seg.text}</Text>;
      })}
    </Text>
  );
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const lines = useMemo(() => code.split('\n'), [code]);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(code);
    hapticSuccess();
    setCopied(true);
    showToast('Code copied', 'success');
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <View
      style={[
        styles.codeBlock,
        { backgroundColor: colors.codeBg, borderColor: colors.borderSubtle },
      ]}
    >
      <View
        style={[
          styles.codeHeader,
          { backgroundColor: colors.codeHeaderBg, borderBottomColor: colors.borderSubtle },
        ]}
      >
        <View style={[styles.langPill, { backgroundColor: colors.surfaceVariant }]}>
          <Text style={[styles.codeLang, { color: colors.textSecondary }]}>
            {language || 'code'}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            void handleCopy();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Copy code"
          style={({ pressed }) => [styles.copyCodeBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons
            name={copied ? 'checkmark' : 'copy-outline'}
            size={14}
            color={copied ? colors.success : colors.textSecondary}
          />
          <Text
            style={[
              styles.copyCodeText,
              { color: copied ? colors.success : colors.textSecondary },
            ]}
          >
            {copied ? 'Copied!' : 'Copy'}
          </Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.codeScroll}
      >
        <Text selectable style={[styles.codeText, { fontFamily: MONO_FONT }]}>
          {lines.map((line, lineIdx) => {
            const tokens = tokenizeCodeLine(line, language);
            return (
              <Text key={lineIdx}>
                {tokens.map((tok, tokIdx) => {
                  const color =
                    tok.kind === 'keyword'
                      ? colors.codeKeyword
                      : tok.kind === 'string'
                        ? colors.codeString
                        : tok.kind === 'comment'
                          ? colors.codeComment
                          : tok.kind === 'number'
                            ? colors.codeNumber
                            : colors.codeText;
                  return (
                    <Text key={tokIdx} style={{ color }}>
                      {tok.text}
                    </Text>
                  );
                })}
                {lineIdx < lines.length - 1 ? '\n' : ''}
              </Text>
            );
          })}
        </Text>
      </ScrollView>
    </View>
  );
}

function MarkdownTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: string[][];
}) {
  const { colors } = useTheme();
  const minCellWidth = headers.length <= 3 ? 116 : 104;

  return (
    <View
      style={[
        styles.tableWrap,
        { borderColor: colors.borderSubtle, backgroundColor: colors.surface },
      ]}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View>
          <View
            style={[
              styles.tableRow,
              {
                backgroundColor: colors.tableHeaderBg,
                borderBottomColor: colors.border,
              },
            ]}
          >
            {headers.map((header, colIdx) => (
              <View
                key={colIdx}
                style={[
                  styles.tableCell,
                  { minWidth: minCellWidth },
                  colIdx < headers.length - 1 && {
                    borderRightWidth: StyleSheet.hairlineWidth,
                    borderRightColor: colors.borderSubtle,
                  },
                ]}
              >
                <InlineText
                  text={header}
                  baseStyle={{ fontSize: 13.5, lineHeight: 19, fontWeight: '700' }}
                />
              </View>
            ))}
          </View>
          {rows.map((row, rowIdx) => (
            <View
              key={rowIdx}
              style={[
                styles.tableRow,
                rowIdx % 2 === 1 && { backgroundColor: colors.tableStripeBg },
                rowIdx < rows.length - 1 && { borderBottomColor: colors.borderSubtle },
                rowIdx === rows.length - 1 && { borderBottomWidth: 0 },
              ]}
            >
              {row.map((cell, colIdx) => (
                <View
                  key={colIdx}
                  style={[
                    styles.tableCell,
                    { minWidth: minCellWidth },
                    colIdx < row.length - 1 && {
                      borderRightWidth: StyleSheet.hairlineWidth,
                      borderRightColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <InlineText
                    text={cell}
                    baseStyle={{ fontSize: 13.5, lineHeight: 19 }}
                  />
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export function MarkdownText({ content }: { content: string }) {
  const { colors, fontScale } = useTheme();
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  if (blocks.length === 0) return null;

  return (
    <View style={styles.container}>
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return <CodeBlock key={idx} language={block.language} code={block.code} />;
        }
        if (block.type === 'table') {
          return <MarkdownTable key={idx} headers={block.headers} rows={block.rows} />;
        }
        if (block.type === 'heading') {
          const base =
            block.level === 1 ? 22 : block.level === 2 ? 19 : block.level === 3 ? 17 : 15.5;
          const fontSize = base * fontScale;
          return (
            <InlineText
              key={idx}
              text={block.text}
              baseStyle={{
                fontSize,
                lineHeight: fontSize + 7 * fontScale,
                fontWeight: '700',
                letterSpacing: -0.2,
                marginTop: idx === 0 ? 0 : spacing.sm,
              }}
            />
          );
        }
        if (block.type === 'blockquote') {
          return (
            <View
              key={idx}
              style={[
                styles.blockquote,
                {
                  borderLeftColor: colors.accent,
                  backgroundColor: colors.accentSoft,
                },
              ]}
            >
              <InlineText
                text={block.text}
                baseStyle={{ color: colors.textSecondary, fontStyle: 'italic' }}
              />
            </View>
          );
        }
        if (block.type === 'bullet') {
          return (
            <View key={idx} style={styles.list}>
              {block.items.map((item, itemIdx) => (
                <View key={itemIdx} style={styles.listRow}>
                  <Text style={[styles.listMarker, { color: colors.accent }]}>•</Text>
                  <View style={styles.listContent}>
                    <InlineText text={item} />
                  </View>
                </View>
              ))}
            </View>
          );
        }
        if (block.type === 'ordered') {
          return (
            <View key={idx} style={styles.list}>
              {block.items.map((item, itemIdx) => (
                <View key={itemIdx} style={styles.listRow}>
                  <Text style={[styles.listIndex, { color: colors.textSecondary }]}>
                    {item.index}.
                  </Text>
                  <View style={styles.listContent}>
                    <InlineText text={item.text} />
                  </View>
                </View>
              ))}
            </View>
          );
        }
        if (block.type === 'hr') {
          return <View key={idx} style={[styles.hr, { backgroundColor: colors.borderSubtle }]} />;
        }
        return <InlineText key={idx} text={block.text} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  bodyText: {
    fontSize: 15.5,
    lineHeight: 24,
  },
  bold: {
    fontWeight: '700',
  },
  italic: {
    fontStyle: 'italic',
  },
  inlineCode: {
    fontSize: 13.5,
    borderRadius: 5,
  },
  link: {
    textDecorationLine: 'underline',
  },
  codeBlock: {
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    marginVertical: 2,
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  langPill: {
    borderRadius: radius.sm - 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  codeLang: {
    fontSize: 11.5,
    fontWeight: '600',
    textTransform: 'lowercase',
  },
  copyCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 28,
    paddingHorizontal: 6,
  },
  copyCodeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  codeScroll: {
    padding: spacing.md,
  },
  codeText: {
    fontSize: 13,
    lineHeight: 20,
  },
  tableWrap: {
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableCell: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    maxWidth: 220,
  },
  blockquote: {
    borderLeftWidth: 3,
    borderTopRightRadius: radius.sm,
    borderBottomRightRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  list: {
    gap: spacing.sm,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingLeft: spacing.xs,
  },
  listMarker: {
    fontSize: 16,
    lineHeight: 24,
    width: 12,
    textAlign: 'center',
  },
  listIndex: {
    fontSize: 14.5,
    lineHeight: 24,
    fontWeight: '600',
    minWidth: 20,
  },
  listContent: {
    flex: 1,
  },
  hr: {
    height: 1,
    marginVertical: spacing.xs,
  },
});
