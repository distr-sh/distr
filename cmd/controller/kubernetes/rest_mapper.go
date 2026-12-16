package main

import (
	"go.uber.org/zap"
	"k8s.io/apimachinery/pkg/api/meta"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"k8s.io/cli-runtime/pkg/genericclioptions"
)

// selfHealingRESTMapper rediscovers the API once when a kind is not found. The wrapped mapper does that on its own
// only while its discovery client is not fresh, and Helm marks the client fresh on every action, so kinds whose CRDs
// were created after the first discovery would never resolve.
type selfHealingRESTMapper struct {
	meta.ResettableRESTMapper
}

func (m selfHealingRESTMapper) RESTMapping(gk schema.GroupKind, versions ...string) (*meta.RESTMapping, error) {
	mapping, err := m.ResettableRESTMapper.RESTMapping(gk, versions...)
	if meta.IsNoMatchError(err) {
		m.reset(gk)
		mapping, err = m.ResettableRESTMapper.RESTMapping(gk, versions...)
	}
	return mapping, err
}

func (m selfHealingRESTMapper) RESTMappings(gk schema.GroupKind, versions ...string) ([]*meta.RESTMapping, error) {
	mappings, err := m.ResettableRESTMapper.RESTMappings(gk, versions...)
	if meta.IsNoMatchError(err) {
		m.reset(gk)
		mappings, err = m.ResettableRESTMapper.RESTMappings(gk, versions...)
	}
	return mappings, err
}

func (m selfHealingRESTMapper) reset(gk schema.GroupKind) {
	logger.Debug("resource kind not found, rediscovering the API", zap.Stringer("groupKind", gk))
	m.Reset()
}

type restClientGetter struct {
	*genericclioptions.ConfigFlags
	mapper meta.RESTMapper
}

func (g restClientGetter) ToRESTMapper() (meta.RESTMapper, error) {
	return g.mapper, nil
}
