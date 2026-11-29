import React from 'react';

export type Channel = 'line' | 'whatsapp';
export const channelOf = (contactId: string): Channel => (contactId.startsWith('wa:') ? 'whatsapp' : 'line');
export const CHANNELS: Channel[] = ['line', 'whatsapp'];
export const CHANNEL_NAME: Record<Channel, string> = { line: 'LINE', whatsapp: 'WhatsApp' };

/**
 * Each channel has its own look, like the app it comes from: the message colours, the bar colour and the icon.
 * Brand colours are fixed on purpose (they identify the channel); text on them is dark so it reads in both themes.
 */
export const CHANNEL_STYLE: Record<Channel, { accent: string; sent: string; sentText: string; canvas: string }> = {
  line: { accent: '#06c755', sent: '#9de48e', sentText: '#10240c', canvas: 'rgba(6,199,85,0.07)' },
  whatsapp: { accent: '#25d366', sent: '#d9fdd3', sentText: '#111b21', canvas: 'rgba(37,211,102,0.07)' },
};

/** The channel's own icon (pictures in public/channels, supplied by the owner). */
export default function ChannelIcon({ channel, size = 28 }: { channel: Channel; size?: number }) {
  return <img src={`/channels/${channel}.png`} alt={CHANNEL_NAME[channel]} width={size} height={size} className="shrink-0 rounded-[22%] object-cover" style={{ width: size, height: size }} />;
}
