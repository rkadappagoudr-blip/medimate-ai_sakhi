import React from 'react';
import { SakhiChatPanel } from '../../components/sakhi/SakhiChatPanel';

export const SakhiPage: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto animate-fade-in">
      <SakhiChatPanel variant="page" />
    </div>
  );
};
