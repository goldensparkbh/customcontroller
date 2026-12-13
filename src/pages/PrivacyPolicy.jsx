import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { i18n } from '../i18n.js';

const PrivacyPolicy = () => {
    const navigate = useNavigate();
    const [currentLang, setCurrentLang] = useState(localStorage.getItem('ez_lang') || 'ar');
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    useEffect(() => {
        document.documentElement.style.overflowY = 'auto';
        document.body.style.overflowY = 'auto';
        return () => {
            document.documentElement.style.overflowY = '';
            document.body.style.overflowY = '';
        };
    }, []);

    useEffect(() => {
        window.scrollTo(0, 0);
        document.documentElement.lang = currentLang;
        document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    }, [currentLang]);

    useEffect(() => {
        document.body.classList.toggle('mobile-nav-open', isMobileMenuOpen);
        return () => document.body.classList.remove('mobile-nav-open');
    }, [isMobileMenuOpen]);

    const t = (key) => i18n[currentLang][key] || key;

    const toggleLang = () => {
        const newLang = currentLang === 'ar' ? 'en' : 'ar';
        setCurrentLang(newLang);
        localStorage.setItem('ez_lang', newLang);
    };

    const closeMobileMenu = () => setIsMobileMenuOpen(false);

    return (
        <div className="policy-page">
            {/* Navbars Removed */}

            <section className="section" style={{ marginTop: '80px', minHeight: '60vh' }}>
                <div className="section-header">
                    <h1 className="section-title">{t('privacyTitle')}</h1>
                </div>
                <div className="policy-content" dangerouslySetInnerHTML={{ __html: t('privacyContent') }} />
            </section>
        </div>
    );
};

export default PrivacyPolicy;
