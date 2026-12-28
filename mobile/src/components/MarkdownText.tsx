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
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { parseInlineMarkdown, parseMarkdownBlocks } from '../lib/markdownParser';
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
  const { colors } = useTheme();
  const segments = useMemo(() => parseInlineMarkdown(text), [text]);

  return (
    <Text selectable style={[styles.bodyText, { color: colors.text }, baseStyle]}>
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

  const handleCopy = async () => {
    await Clipboard.setStringAsync(code);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    showToast('Code copied', 'success');
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <View
      style={[
        styles.codeBlock,
        { backgroundColor: colors.codeBg, borderColor: colors.border },
      ]}
    >
      <View
        style={[
          styles.codeHeader,
          { backgroundColor: colors.codeHeaderBg, borderBottomColor: colors.border },
        ]}
      >
        <Text style={[styles.codeLang, { color: colors.textSecondary }]}>
          {language || 'text'}
        </Text>
        <Pressable
          onPress={handleCopy}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Copy code"
          style={({ pressed }) => [styles.copyCodeBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons
            name={copied ? 'checkmark' : 'copy-outline'}
            size={15}
            color={copied ? colors.success : colors.textSecondary}
          />
          <Text
            style={[
              styles.copyCodeText,
              { color: copied ? colors.success : colors.textSecondary },
            ]}
          >
            {copied ? 'Copied' : 'Copy'}
          </Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.codeScroll}
      >
        <Text
          selectable
          style={[
            styles.codeText,
            { color: colors.codeText, fontFamily: MONO_FONT },
          ]}
        >
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

export function MarkdownText({ content }: { content: string }) {
  const { colors } = useTheme();
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  if (blocks.length === 0) return null;

  return (
    <View style={styles.container}>
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return <CodeBlock key={idx} language={block.language} code={block.code} />;
        }
        if (block.type === 'heading') {
          const fontSize =
            block.level === 1 ? 22 : block.level === 2 ? 19 : block.level === 3 ? 17 : 15.5;
          return (
            <InlineText
              key={idx}
              text={block.text}
              baseStyle={{
                fontSize,
                lineHeight: fontSize + 7,
                fontWeight: '700',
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
                  <Text style={[styles.listMarker, { color: colors.textSecondary }]}>•</Text>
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
          return (
            <View
              key={idx}
              style={[styles.hr, { backgroundColor: colors.border }]}
            />
          );
        }
        return <InlineText key={idx} text={block.text} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm + 2,
  },
  bodyText: {
    fontSize: 15.5,
    lineHeight: 23,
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
    marginVertical: spacing.xs,
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  codeLang: {
    fontSize: 12,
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
  blockquote: {
    borderLeftWidth: 3,
    borderTopRightRadius: radius.sm,
    borderBottomRightRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  list: {
    gap: spacing.xs + 2,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingLeft: spacing.xs,
  },
  listMarker: {
    fontSize: 16,
    lineHeight: 23,
    width: 12,
    textAlign: 'center',
  },
  listIndex: {
    fontSize: 14.5,
    lineHeight: 23,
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
