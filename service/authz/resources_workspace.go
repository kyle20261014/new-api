package authz

const ResourceWorkspace = "workspace"

var (
	WorkspaceAdminRead  = Permission{Resource: ResourceWorkspace, Action: "read"}
	WorkspaceAdminWrite = Permission{Resource: ResourceWorkspace, Action: "write"}
)

func init() {
	RegisterResource(ResourceDefinition{
		Resource: ResourceWorkspace,
		LabelKey: "AI workspace operations",
		Actions: []ActionDefinition{
			{
				Action:         "read",
				LabelKey:       "View workspace operations",
				DescriptionKey: "View workspace model metadata, help articles, site messages, complaints, feedbacks, and support configuration.",
				DefaultRoles:   []string{BuiltInRoleAdmin},
			},
			{
				Action:         "write",
				LabelKey:       "Manage workspace operations",
				DescriptionKey: "Manage workspace model metadata, help articles, site messages, ticket replies, and support configuration.",
				DefaultRoles:   []string{BuiltInRoleAdmin},
			},
		},
	})
}
